import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Release } from "@prisma/client";
import { prisma } from "../db";
import {
  PATCH_BLOCK_SIZE,
  PATCH_MAX_INSERT_BYTES,
  PATCH_MIN_SAVING_RATIO,
} from "../infra/constants";
import { AppError } from "../infra/errors";
import { ensureStorageDirs, resolveStoredPath, storagePath } from "../infra/paths";

/** 补丁文件魔数，客户端按同一格式解析 */
const PATCH_MAGIC = Buffer.from("ASPT1", "ascii");

/** 补丁头部长度：魔数 5 字节 + 旧包大小 8 字节 + 新包大小 8 字节 */
const PATCH_HEADER_BYTES = 21;

/** COPY 记录：从旧包指定偏移复制指定长度 */
const OP_COPY = 0x01;

/** INSERT 记录：直接写入新内容 */
const OP_INSERT = 0x02;

/** 补丁不可用原因 */
export type PatchUnavailableReason =
  | "NO_SOURCE"
  | "SOURCE_FILE_MISSING"
  | "TARGET_FILE_MISSING"
  | "PATCH_TOO_LARGE";

/** 补丁构建结果 */
export type PatchBuildResult =
  | {
      /** 可用补丁 */
      available: true;
      /** 源版本号 */
      fromVersionCode: number;
      /** 补丁字节数 */
      size: number;
      /** 补丁 SHA-256 */
      sha256: string;
      /** 源安装包 SHA-256 */
      sourceSha256: string;
      /** 目标安装包 SHA-256 */
      targetSha256: string;
    }
  | {
      /** 不可用 */
      available: false;
      /** 不可用原因 */
      reason: PatchUnavailableReason;
    };

/** 落盘的补丁元信息，避免每次请求重复计算摘要 */
interface PatchCacheMeta {
  /** 补丁字节数 */
  size: number;
  /** 补丁 SHA-256 */
  sha256: string;
  /** 源安装包 SHA-256 */
  sourceSha256: string;
  /** 目标安装包 SHA-256 */
  targetSha256: string;
  /** 生成时间（毫秒时间戳） */
  createdAt: number;
}

/** 同一份补丁的并发构建任务，避免重复计算 */
const buildJobs = new Map<string, Promise<PatchBuildResult>>();

/**
 * 计算 SHA-256 十六进制摘要。
 * @param buffer 待计算数据
 * @returns 小写十六进制摘要
 */
function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * 计算弱滚动校验和（rsync 算法，16 位模运算）。
 * @param buffer 数据缓冲
 * @param start 窗口起始偏移
 * @param length 窗口长度
 * @returns a、b 两个 16 位校验值
 */
function weakHash(buffer: Buffer, start: number, length: number): { a: number; b: number } {
  let a = 0;
  let b = 0;
  for (let i = 0; i < length; i += 1) {
    const value = buffer[start + i];
    a = (a + value) & 0xffff;
    b = (b + (length - i) * value) & 0xffff;
  }
  return { a, b };
}

/**
 * 构建旧包分块索引：弱校验和 → 旧包偏移列表。
 * @param oldBuffer 旧安装包内容
 * @param blockSize 分块大小
 * @returns 索引表
 */
function buildIndex(oldBuffer: Buffer, blockSize: number): Map<number, number[]> {
  const index = new Map<number, number[]>();
  for (let offset = 0; offset + blockSize <= oldBuffer.length; offset += blockSize) {
    const { a, b } = weakHash(oldBuffer, offset, blockSize);
    const key = ((b << 16) | a) >>> 0;
    const list = index.get(key);
    if (list) list.push(offset);
    else index.set(key, [offset]);
  }
  return index;
}

/**
 * 生成 ASPT1 格式增量补丁。
 *
 * 采用 rsync 式滚动校验：旧包按 4KB 分块建索引，扫描新包时命中且逐字节相等
 * 则输出 COPY，否则累积为 INSERT。末尾不足一个分块的尾部优先与旧包尾部比对，
 * 避免每个补丁都固定多出几 KB 字面量。
 *
 * @param oldBuffer 旧安装包内容
 * @param newBuffer 新安装包内容
 * @returns 补丁二进制
 */
export function buildPatch(oldBuffer: Buffer, newBuffer: Buffer): Buffer {
  const blockSize = PATCH_BLOCK_SIZE;
  const index = buildIndex(oldBuffer, blockSize);

  const chunks: Buffer[] = [];
  const header = Buffer.alloc(PATCH_HEADER_BYTES);
  PATCH_MAGIC.copy(header, 0);
  header.writeBigUInt64BE(BigInt(oldBuffer.length), 5);
  header.writeBigUInt64BE(BigInt(newBuffer.length), 13);
  chunks.push(header);

  /** 追加一条 COPY 记录 */
  const emitCopy = (offset: number, length: number): void => {
    const record = Buffer.alloc(13);
    record.writeUInt8(OP_COPY, 0);
    record.writeBigUInt64BE(BigInt(offset), 1);
    record.writeUInt32BE(length, 9);
    chunks.push(record);
  };

  /** 追加 INSERT 记录，超长内容按上限切分 */
  const emitInsert = (start: number, end: number): void => {
    let cursor = start;
    while (cursor < end) {
      const length = Math.min(PATCH_MAX_INSERT_BYTES, end - cursor);
      const record = Buffer.alloc(5);
      record.writeUInt8(OP_INSERT, 0);
      record.writeUInt32BE(length, 1);
      chunks.push(record, newBuffer.subarray(cursor, cursor + length));
      cursor += length;
    }
  };

  let pos = 0;
  let literalStart = 0;
  let hasWindow = false;
  let a = 0;
  let b = 0;

  while (pos + blockSize <= newBuffer.length) {
    if (!hasWindow) {
      const hash = weakHash(newBuffer, pos, blockSize);
      a = hash.a;
      b = hash.b;
      hasWindow = true;
    }

    const key = ((b << 16) | a) >>> 0;
    const candidates = index.get(key);
    let matchedOffset = -1;
    if (candidates) {
      for (const offset of candidates) {
        if (
          newBuffer.compare(oldBuffer, offset, offset + blockSize, pos, pos + blockSize) === 0
        ) {
          matchedOffset = offset;
          break;
        }
      }
    }

    if (matchedOffset >= 0) {
      if (pos > literalStart) emitInsert(literalStart, pos);
      emitCopy(matchedOffset, blockSize);
      pos += blockSize;
      literalStart = pos;
      hasWindow = false;
      continue;
    }

    if (pos + blockSize < newBuffer.length) {
      // 窗口右移一字节，按滚动公式更新弱校验和
      const out = newBuffer[pos];
      const incoming = newBuffer[pos + blockSize];
      a = (a - out + incoming) & 0xffff;
      b = (b - blockSize * out + a) & 0xffff;
      pos += 1;
      continue;
    }

    break;
  }

  if (newBuffer.length > literalStart) {
    const tailLength = newBuffer.length - literalStart;
    const oldTailOffset = oldBuffer.length - tailLength;
    const tailMatched =
      oldTailOffset >= 0 &&
      newBuffer.compare(
        oldBuffer,
        oldTailOffset,
        oldBuffer.length,
        literalStart,
        newBuffer.length,
      ) === 0;
    if (tailMatched) emitCopy(oldTailOffset, tailLength);
    else emitInsert(literalStart, newBuffer.length);
  }

  return Buffer.concat(chunks);
}

/**
 * 应用 ASPT1 增量补丁重建新包。
 * @param oldBuffer 旧安装包内容
 * @param patchBuffer 补丁内容
 * @returns 重建后的新安装包
 * @throws AppError 补丁格式非法、长度越界或重建长度不符时抛出
 */
export function applyPatch(oldBuffer: Buffer, patchBuffer: Buffer): Buffer {
  if (
    patchBuffer.length < PATCH_HEADER_BYTES ||
    !patchBuffer.subarray(0, PATCH_MAGIC.length).equals(PATCH_MAGIC)
  ) {
    throw new AppError("VALIDATION_FAILED", "补丁格式无效");
  }

  const oldSize = Number(patchBuffer.readBigUInt64BE(5));
  const newSize = Number(patchBuffer.readBigUInt64BE(13));
  if (oldBuffer.length !== oldSize) {
    throw new AppError("VALIDATION_FAILED", "旧版本安装包与补丁不匹配");
  }
  if (newSize > Number.MAX_SAFE_INTEGER) {
    throw new AppError("VALIDATION_FAILED", "补丁声明的目标大小非法");
  }

  const output = Buffer.alloc(newSize);
  let cursor = 0;
  let pointer = PATCH_HEADER_BYTES;

  while (pointer < patchBuffer.length) {
    const type = patchBuffer.readUInt8(pointer);
    pointer += 1;

    if (type === OP_COPY) {
      if (pointer + 12 > patchBuffer.length) {
        throw new AppError("VALIDATION_FAILED", "补丁记录被截断");
      }
      const offset = Number(patchBuffer.readBigUInt64BE(pointer));
      const length = patchBuffer.readUInt32BE(pointer + 8);
      pointer += 12;
      if (offset + length > oldSize || cursor + length > newSize) {
        throw new AppError("VALIDATION_FAILED", "补丁复制范围越界");
      }
      oldBuffer.copy(output, cursor, offset, offset + length);
      cursor += length;
      continue;
    }

    if (type === OP_INSERT) {
      if (pointer + 4 > patchBuffer.length) {
        throw new AppError("VALIDATION_FAILED", "补丁记录被截断");
      }
      const length = patchBuffer.readUInt32BE(pointer);
      pointer += 4;
      if (pointer + length > patchBuffer.length || cursor + length > newSize) {
        throw new AppError("VALIDATION_FAILED", "补丁写入范围越界");
      }
      patchBuffer.copy(output, cursor, pointer, pointer + length);
      pointer += length;
      cursor += length;
      continue;
    }

    throw new AppError("VALIDATION_FAILED", `未知补丁记录类型：${type}`);
  }

  if (cursor !== newSize) {
    throw new AppError("VALIDATION_FAILED", "补丁重建长度与目标不符");
  }
  return output;
}

/**
 * 读取补丁元信息，目标包或源包摘要变化时视为失效。
 * @param metaPath 元信息文件绝对路径
 * @param patchPath 补丁文件绝对路径
 * @param sourceSha256 源安装包摘要
 * @param targetSha256 目标安装包摘要
 * @returns 有效元信息，缺失或失效时返回 null
 */
async function readCacheMeta(
  metaPath: string,
  patchPath: string,
  sourceSha256: string,
  targetSha256: string,
): Promise<PatchCacheMeta | null> {
  try {
    const raw = await fs.readFile(metaPath, "utf8");
    const meta = JSON.parse(raw) as PatchCacheMeta;
    if (meta.sourceSha256 !== sourceSha256 || meta.targetSha256 !== targetSha256) return null;
    const stat = await fs.stat(patchPath);
    if (!stat.isFile() || stat.size !== meta.size) return null;
    return meta;
  } catch {
    return null;
  }
}

/**
 * 读取存储文件内容。
 * @param storedPath 以存储根目录为基准的相对路径
 * @returns 文件内容，不存在时返回 null
 */
async function readStored(storedPath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(resolveStoredPath(storedPath));
  } catch {
    return null;
  }
}

/**
 * 实际构建并落盘补丁（同一进程内串行复用）。
 * @param target 目标版本记录
 * @param source 源版本记录
 * @param patchPath 补丁文件绝对路径
 * @param metaPath 元信息文件绝对路径
 * @returns 构建结果
 */
async function buildAndStore(
  target: Release,
  source: Release,
  patchPath: string,
  metaPath: string,
): Promise<PatchBuildResult> {
  const cached = await readCacheMeta(metaPath, patchPath, source.sha256, target.sha256);
  if (cached) {
    return {
      available: true,
      fromVersionCode: source.versionCode,
      size: cached.size,
      sha256: cached.sha256,
      sourceSha256: cached.sourceSha256,
      targetSha256: cached.targetSha256,
    };
  }

  const [oldBuffer, newBuffer] = await Promise.all([
    readStored(source.filePath),
    readStored(target.filePath),
  ]);
  if (!oldBuffer) return { available: false, reason: "SOURCE_FILE_MISSING" };
  if (!newBuffer) return { available: false, reason: "TARGET_FILE_MISSING" };

  const patchBuffer = buildPatch(oldBuffer, newBuffer);
  // 补丁不够小时直接走全量下载，避免浪费客户端算力与流量
  if (patchBuffer.length >= newBuffer.length * PATCH_MIN_SAVING_RATIO) {
    return { available: false, reason: "PATCH_TOO_LARGE" };
  }

  const meta: PatchCacheMeta = {
    size: patchBuffer.length,
    sha256: sha256Hex(patchBuffer),
    sourceSha256: source.sha256,
    targetSha256: target.sha256,
    createdAt: Date.now(),
  };

  ensureStorageDirs();
  await fs.mkdir(path.dirname(patchPath), { recursive: true });
  await fs.writeFile(patchPath, patchBuffer);
  await fs.writeFile(metaPath, JSON.stringify(meta), "utf8");

  return {
    available: true,
    fromVersionCode: source.versionCode,
    size: meta.size,
    sha256: meta.sha256,
    sourceSha256: meta.sourceSha256,
    targetSha256: meta.targetSha256,
  };
}

/**
 * 获取或按需生成从旧版本到目标版本的增量补丁。
 *
 * 补丁按「应用 + 源版本 + 目标版本」缓存到存储目录；目标包或源包被覆盖后
 * 摘要不一致会自动重新生成。并发请求共享同一次构建。
 *
 * @param target 目标版本记录
 * @param fromVersionCode 客户端已安装版本号
 * @returns 补丁可用信息或不可用原因
 */
export async function getOrCreatePatch(
  target: Release,
  fromVersionCode: number,
): Promise<PatchBuildResult> {
  if (!Number.isInteger(fromVersionCode) || fromVersionCode <= 0 || fromVersionCode >= target.versionCode) {
    return { available: false, reason: "NO_SOURCE" };
  }

  const source = await findSourceRelease(target.appId, fromVersionCode);
  if (!source) return { available: false, reason: "NO_SOURCE" };

  ensureStorageDirs();
  const dir = storagePath("patches", target.appId);
  const base = path.join(dir, `${fromVersionCode}-to-${target.versionCode}`);
  const patchPath = `${base}.aspatch`;
  const metaPath = `${base}.json`;

  const cached = await readCacheMeta(metaPath, patchPath, source.sha256, target.sha256);
  if (cached) {
    return {
      available: true,
      fromVersionCode: source.versionCode,
      size: cached.size,
      sha256: cached.sha256,
      sourceSha256: cached.sourceSha256,
      targetSha256: cached.targetSha256,
    };
  }

  const running = buildJobs.get(patchPath);
  if (running) return running;

  const job = buildAndStore(target, source, patchPath, metaPath).finally(() => {
    buildJobs.delete(patchPath);
  });
  buildJobs.set(patchPath, job);
  return job;
}

/**
 * 查询可作为补丁源的旧版本记录。
 * @param appId 应用 ID
 * @param versionCode 旧版本号
 * @returns 版本记录，不存在时返回 null
 */
async function findSourceRelease(appId: string, versionCode: number): Promise<Release | null> {
  return prisma.release.findFirst({
    where: { appId, versionCode, status: { in: ["PUBLISHED", "ARCHIVED"] } },
  });
}

/**
 * 定位已生成的补丁文件绝对路径（供下载路由使用）。
 * @param appId 应用 ID
 * @param fromVersionCode 源版本号
 * @param toVersionCode 目标版本号
 * @returns 补丁文件绝对路径
 */
export function locatePatchFile(
  appId: string,
  fromVersionCode: number,
  toVersionCode: number,
): string {
  return path.join(
    storagePath("patches", appId),
    `${fromVersionCode}-to-${toVersionCode}.aspatch`,
  );
}

/**
 * 删除以指定版本为目标版本的全部补丁缓存。
 * @param appId 应用 ID
 * @param toVersionCode 目标版本号
 * @returns 无
 */
export async function removePatchesForVersion(appId: string, toVersionCode: number): Promise<void> {
  const dir = storagePath("patches", appId);
  const suffix = `-to-${toVersionCode}`;
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return;
  }

  await Promise.all(
    entries
      .filter((name) => name.endsWith(`${suffix}.aspatch`) || name.endsWith(`${suffix}.json`))
      .map((name) => fs.rm(path.join(dir, name), { force: true })),
  );
}
