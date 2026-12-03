import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { finished } from "node:stream/promises";
import { AppError } from "../infra/errors";
import { storagePath } from "../infra/paths";
import { stageApkFromFile, type StagedApkSummary } from "./apk-staging.service";

/** 默认分片大小：5 MB */
export const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024;
/** 允许的最小分片：1 MB */
export const MIN_CHUNK_SIZE = 1024 * 1024;
/** 允许的最大分片：16 MB */
export const MAX_CHUNK_SIZE = 16 * 1024 * 1024;
/** 单个上传会话最多分片数，避免异常参数刷出海量小文件 */
export const MAX_CHUNKS = 4096;
/** 上传会话有效期：24 小时 */
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
/** 上传会话根目录（相对 tmp） */
const UPLOAD_DIR = "apk-uploads";
/** 会话 ID 格式（UUID） */
const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** SHA-256 十六进制格式 */
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/** 会话不可变的元数据 */
interface ApkUploadMeta {
  id: string;
  actor: string;
  createdAt: string;
  filename: string;
  fileSize: number;
  /** 客户端申报的整文件 SHA-256，可为空，完成时以实际合并结果为准 */
  sha256: string;
  chunkSize: number;
  totalChunks: number;
}

/** 单个分片的完成凭证 */
interface ApkChunkReceipt {
  index: number;
  sha256: string;
  size: number;
}

/** 返回给前端的会话状态 */
export interface ApkUploadStatus {
  uploadId: string;
  filename: string;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  /** 已完成分片下标，升序 */
  received: number[];
  /** 已完成分片字节数 */
  uploadedBytes: number;
}

/** 初始化参数 */
export interface InitApkUploadInput {
  actor: string;
  filename: string;
  fileSize: number;
  maxBytes: number;
  chunkSize?: number;
  sha256?: string;
  /** 续传时传入上次的 uploadId */
  uploadId?: string;
}

/** 正在合并的会话，防止重复 complete 并发读写同一目录 */
const completing = new Set<string>();

/**
 * 校验会话 ID 并返回会话目录。
 * @param id 会话 ID
 * @returns 绝对路径
 * @throws AppError 格式非法时抛出
 */
function uploadDir(id: string): string {
  if (!UPLOAD_ID_PATTERN.test(id)) {
    throw new AppError("VALIDATION_FAILED", "上传会话 ID 非法");
  }
  return storagePath("tmp", UPLOAD_DIR, id);
}

/**
 * 分片数据目录。
 * @param id 会话 ID
 * @returns 绝对路径
 */
function chunksDir(id: string): string {
  return path.join(/*turbopackIgnore: true*/ uploadDir(id), "chunks");
}

/**
 * 分片数据文件：按内容 SHA-256 命名，天然去重。
 * @param id 会话 ID
 * @param sha256 分片摘要
 * @returns 绝对路径
 */
function chunkDataPath(id: string, sha256: string): string {
  if (!SHA256_PATTERN.test(sha256)) {
    throw new AppError("VALIDATION_FAILED", "分片摘要格式非法");
  }
  return path.join(/*turbopackIgnore: true*/ chunksDir(id), `${sha256}.part`);
}

/**
 * 分片完成凭证路径。
 * @param id 会话 ID
 * @param index 分片下标
 * @returns 绝对路径
 */
function chunkReceiptPath(id: string, index: number): string {
  return path.join(/*turbopackIgnore: true*/ chunksDir(id), `${index}.json`);
}

/**
 * 计算 Buffer 的 SHA-256。
 * @param data 分片内容
 * @returns 小写十六进制摘要
 */
function sha256Of(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * 清洗文件名：只保留最后一段，去掉控制字符并限长，仅用于展示。
 * @param value 原始文件名
 * @returns 安全文件名
 */
function normalizeFilename(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  const base = raw.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200) || "app.apk";
}

/**
 * 规范化分片大小：非法值回退默认 5 MB。
 * @param value 客户端申报值
 * @returns 合法分片大小
 */
function normalizeChunkSize(value: unknown): number {
  const size = Number(value);
  if (!Number.isInteger(size) || size < MIN_CHUNK_SIZE || size > MAX_CHUNK_SIZE) {
    return DEFAULT_CHUNK_SIZE;
  }
  return size;
}

/**
 * 读取会话元数据。
 * @param id 会话 ID
 * @returns 元数据
 * @throws AppError 不存在或已过期时抛出 NOT_FOUND
 */
async function readMeta(id: string): Promise<ApkUploadMeta> {
  const dir = uploadDir(id);
  const raw = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir, "meta.json"), "utf8").catch(
    () => null,
  );
  if (!raw) {
    throw new AppError("NOT_FOUND", "上传会话不存在或已过期，请重新上传");
  }

  let meta: ApkUploadMeta;
  try {
    meta = JSON.parse(raw) as ApkUploadMeta;
  } catch {
    throw new AppError("NOT_FOUND", "上传会话已损坏，请重新上传");
  }

  if (Date.now() - new Date(meta.createdAt).getTime() > UPLOAD_TTL_MS) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw new AppError("NOT_FOUND", "上传会话已过期，请重新上传");
  }
  return meta;
}

/**
 * 校验上传者是否拥有该会话。
 * @param meta 会话元数据
 * @param actor 当前上传者
 * @throws AppError 不匹配时抛出 FORBIDDEN
 */
function assertOwner(meta: ApkUploadMeta, actor: string): void {
  if (meta.actor !== actor) {
    throw new AppError("FORBIDDEN", "该上传会话属于其他账号，请重新上传");
  }
}

/**
 * 读取全部分片凭证。
 * @param id 会话 ID
 * @returns 下标到凭证的映射
 */
async function readReceipts(id: string): Promise<Map<number, ApkChunkReceipt>> {
  const dir = chunksDir(id);
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const receipts = new Map<number, ApkChunkReceipt>();

  await Promise.all(
    names
      .filter((name) => /^\d+\.json$/.test(name))
      .map(async (name) => {
        const raw = await fs
          .readFile(path.join(/*turbopackIgnore: true*/ dir, name), "utf8")
          .catch(() => null);
        if (!raw) return;
        try {
          const receipt = JSON.parse(raw) as ApkChunkReceipt;
          if (
            Number.isInteger(receipt.index) &&
            receipt.index >= 0 &&
            SHA256_PATTERN.test(receipt.sha256) &&
            Number.isInteger(receipt.size) &&
            receipt.size > 0
          ) {
            receipts.set(receipt.index, receipt);
          }
        } catch {
          // 损坏的凭证忽略，客户端会重新上传该分片
        }
      }),
  );

  return receipts;
}

/**
 * 根据元数据与凭证构造状态。
 * @param meta 元数据
 * @param receipts 分片凭证
 * @returns 会话状态
 */
function statusOf(meta: ApkUploadMeta, receipts: Map<number, ApkChunkReceipt>): ApkUploadStatus {
  const received = [...receipts.keys()].sort((a, b) => a - b);
  const uploadedBytes = received.reduce((sum, index) => sum + (receipts.get(index)?.size ?? 0), 0);
  return {
    uploadId: meta.id,
    filename: meta.filename,
    fileSize: meta.fileSize,
    chunkSize: meta.chunkSize,
    totalChunks: meta.totalChunks,
    received,
    uploadedBytes,
  };
}

/**
 * 计算指定分片的期望字节数（最后一片可能不足 chunkSize）。
 * @param meta 元数据
 * @param index 分片下标
 * @returns 期望字节数
 */
function expectedChunkBytes(meta: ApkUploadMeta, index: number): number {
  if (index === meta.totalChunks - 1) {
    return meta.fileSize - meta.chunkSize * (meta.totalChunks - 1);
  }
  return meta.chunkSize;
}

/**
 * 清理超过有效期的上传会话。
 * @returns 无
 */
export async function cleanupExpiredApkUploads(): Promise<void> {
  const root = storagePath("tmp", UPLOAD_DIR);
  let entries: string[];
  try {
    entries = await fs.readdir(root);
  } catch {
    return;
  }

  const now = Date.now();
  await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(/*turbopackIgnore: true*/ root, entry);
      try {
        const stat = await fs.stat(target);
        if (stat.isDirectory() && now - stat.mtimeMs > UPLOAD_TTL_MS) {
          await fs.rm(target, { recursive: true, force: true });
        }
      } catch {
        // 单个会话清理失败不影响上传
      }
    }),
  );
}

/**
 * 初始化或恢复分片上传会话。
 *
 * 传入 uploadId 时校验文件信息一致后直接返回已完成分片；客户端据此只补传缺失部分。
 *
 * @param input 文件信息、大小上限与上传者
 * @returns 会话状态
 * @throws AppError 参数非法、超限或恢复信息不匹配时抛出
 */
export async function initApkUpload(input: InitApkUploadInput): Promise<ApkUploadStatus> {
  void cleanupExpiredApkUploads();

  const actor = input.actor.trim().slice(0, 100);
  if (!actor) throw new AppError("UNAUTHORIZED", "缺少上传者身份");

  const filename = normalizeFilename(input.filename);
  const fileSize = Number(input.fileSize);
  if (!Number.isInteger(fileSize) || fileSize <= 0) {
    throw new AppError("VALIDATION_FAILED", "fileSize 必须为正整数");
  }
  if (fileSize > input.maxBytes) {
    throw new AppError("FILE_TOO_LARGE", "APK 体积超过上传上限");
  }

  if (input.uploadId) {
    const existing = await readMeta(input.uploadId);
    assertOwner(existing, actor);
    if (existing.fileSize !== fileSize || existing.filename !== filename) {
      throw new AppError("VALIDATION_FAILED", "上传会话与当前文件不一致，请重新上传");
    }
    return statusOf(existing, await readReceipts(existing.id));
  }

  const chunkSize = normalizeChunkSize(input.chunkSize);
  const totalChunks = Math.ceil(fileSize / chunkSize);
  if (totalChunks > MAX_CHUNKS) {
    throw new AppError("VALIDATION_FAILED", `分片数量超过上限（${MAX_CHUNKS}）`);
  }

  const sha256 = typeof input.sha256 === "string" ? input.sha256.trim().toLowerCase() : "";
  if (sha256 && !SHA256_PATTERN.test(sha256)) {
    throw new AppError("VALIDATION_FAILED", "sha256 格式非法");
  }

  const id = randomUUID();
  const dir = uploadDir(id);
  await fs.mkdir(chunksDir(id), { recursive: true });

  const meta: ApkUploadMeta = {
    id,
    actor,
    createdAt: new Date().toISOString(),
    filename,
    fileSize,
    sha256,
    chunkSize,
    totalChunks,
  };
  await fs.writeFile(
    path.join(/*turbopackIgnore: true*/ dir, "meta.json"),
    JSON.stringify(meta),
    "utf8",
  );

  return statusOf(meta, new Map());
}

/**
 * 查询会话状态，用于断点续传。
 * @param id 会话 ID
 * @param actor 当前上传者
 * @returns 会话状态
 */
export async function getApkUploadStatus(id: string, actor: string): Promise<ApkUploadStatus> {
  const meta = await readMeta(id);
  assertOwner(meta, actor);
  return statusOf(meta, await readReceipts(id));
}

/**
 * 写入单个分片：校验大小与 SHA-256，按摘要落盘并记录完成凭证。
 *
 * 同一分片重复上传相同内容直接返回成功；内容不同则拒绝，避免不同文件混入同一会话。
 *
 * @param input 会话 ID、分片下标、内容、声明的摘要与上传者
 * @returns 最新会话状态
 * @throws AppError 会话不存在、越界、大小或摘要不符时抛出
 */
export async function putApkChunk(input: {
  id: string;
  index: number;
  data: Buffer;
  actor: string;
  sha256?: string | null;
}): Promise<ApkUploadStatus> {
  const meta = await readMeta(input.id);
  assertOwner(meta, input.actor);

  const index = Number(input.index);
  if (!Number.isInteger(index) || index < 0 || index >= meta.totalChunks) {
    throw new AppError("VALIDATION_FAILED", "分片下标越界");
  }

  const expected = expectedChunkBytes(meta, index);
  if (input.data.length !== expected) {
    throw new AppError(
      "VALIDATION_FAILED",
      `分片大小不符：第 ${index} 片应为 ${expected} 字节，实际 ${input.data.length} 字节`,
    );
  }

  const actual = sha256Of(input.data);
  const declared = (input.sha256 ?? "").trim().toLowerCase();
  if (declared && declared !== actual) {
    throw new AppError("VALIDATION_FAILED", "分片 SHA-256 校验失败，请重传该分片");
  }

  const receipts = await readReceipts(meta.id);
  const previous = receipts.get(index);
  if (previous) {
    if (previous.sha256 === actual) {
      return statusOf(meta, receipts);
    }
    throw new AppError("VERSION_CONFLICT", "该分片已存在不同内容，请重新开始上传");
  }

  const dataPath = chunkDataPath(meta.id, actual);
  const exists = await fs
    .access(dataPath)
    .then(() => true)
    .catch(() => false);
  if (!exists) {
    const temp = `${dataPath}.${randomUUID()}.tmp`;
    await fs.writeFile(temp, input.data);
    try {
      await fs.rename(temp, dataPath);
    } catch (error) {
      // 并发上传相同内容时目标可能已由另一请求写入
      const code = (error as NodeJS.ErrnoException).code;
      if (!["EEXIST", "EPERM", "EACCES"].includes(code ?? "")) throw error;
      await fs.rm(temp, { force: true }).catch(() => undefined);
    }
  }

  const receipt: ApkChunkReceipt = { index, sha256: actual, size: input.data.length };
  try {
    // wx 原子创建：同一分片并发写入只有一个能成功
    await fs.writeFile(chunkReceiptPath(meta.id, index), JSON.stringify(receipt), {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const latest = await readReceipts(meta.id);
    const saved = latest.get(index);
    if (!saved || saved.sha256 !== actual) {
      throw new AppError("VERSION_CONFLICT", "分片并发写入冲突，请重试");
    }
    return statusOf(meta, latest);
  }

  receipts.set(index, receipt);
  return statusOf(meta, receipts);
}

/**
 * 按顺序合并分片，同时计算整文件 SHA-256 与大小。
 * @param meta 会话元数据
 * @param receipts 分片凭证
 * @returns 合并文件路径、摘要与大小
 */
async function mergeChunks(
  meta: ApkUploadMeta,
  receipts: Map<number, ApkChunkReceipt>,
): Promise<{ mergedPath: string; sha256: string; fileSize: number }> {
  const mergedPath = path.join(/*turbopackIgnore: true*/ uploadDir(meta.id), "merged.apk");
  await fs.rm(mergedPath, { force: true }).catch(() => undefined);

  const output = createWriteStream(mergedPath, { flags: "wx" });
  const done = finished(output);
  // 写入失败时由 writeChunk 抛出，这里提前挂一个空 catch，避免 done 变成未处理拒绝
  done.catch(() => undefined);
  const hash = createHash("sha256");
  let fileSize = 0;

  /** 写入一块数据，等待落盘回调，天然遵守背压 */
  const writeChunk = (buffer: Buffer) =>
    new Promise<void>((resolve, reject) => {
      output.write(buffer, (error) => (error ? reject(error) : resolve()));
    });

  try {
    for (let index = 0; index < meta.totalChunks; index += 1) {
      const receipt = receipts.get(index);
      if (!receipt) throw new AppError("VALIDATION_FAILED", `缺少第 ${index} 个分片`);
      const source = createReadStream(chunkDataPath(meta.id, receipt.sha256));
      for await (const chunk of source) {
        const buffer = chunk as Buffer;
        fileSize += buffer.length;
        hash.update(buffer);
        await writeChunk(buffer);
      }
    }
    output.end();
    await done;
  } catch (error) {
    output.destroy();
    await fs.rm(mergedPath, { force: true }).catch(() => undefined);
    throw error;
  }

  return { mergedPath, sha256: hash.digest("hex"), fileSize };
}

/**
 * 完成上传：合并全部分片、校验整文件摘要，再交给暂存解析流程。
 *
 * @param input 会话 ID、大小上限与上传者
 * @returns 暂存 token、解析结果与图标候选
 * @throws AppError 分片缺失、摘要不符或 APK 非法时抛出
 */
export async function completeApkUpload(input: {
  id: string;
  actor: string;
  maxBytes: number;
}): Promise<StagedApkSummary> {
  const meta = await readMeta(input.id);
  assertOwner(meta, input.actor);

  if (completing.has(meta.id)) {
    throw new AppError("VERSION_CONFLICT", "该上传正在合并中，请稍候重试");
  }

  const receipts = await readReceipts(meta.id);
  const missing: number[] = [];
  for (let index = 0; index < meta.totalChunks; index += 1) {
    if (!receipts.has(index)) missing.push(index);
  }
  if (missing.length > 0) {
    throw new AppError("VALIDATION_FAILED", "仍有分片未上传完成", {
      missing,
      received: [...receipts.keys()].sort((a, b) => a - b),
    });
  }

  completing.add(meta.id);
  try {
    const merged = await mergeChunks(meta, receipts);
    if (merged.fileSize !== meta.fileSize) {
      throw new AppError(
        "VALIDATION_FAILED",
        `合并后大小不符：期望 ${meta.fileSize} 字节，实际 ${merged.fileSize} 字节`,
      );
    }
    if (meta.sha256 && meta.sha256 !== merged.sha256) {
      throw new AppError("VALIDATION_FAILED", "整文件 SHA-256 校验失败，请重新上传");
    }

    try {
      const staged = await stageApkFromFile({
        filePath: merged.mergedPath,
        maxBytes: input.maxBytes,
        actor: meta.actor,
        sha256: merged.sha256,
        fileSize: merged.fileSize,
      });
      await fs.rm(uploadDir(meta.id), { recursive: true, force: true }).catch(() => undefined);
      return staged;
    } catch (error) {
      await fs.rm(merged.mergedPath, { force: true }).catch(() => undefined);
      throw error;
    }
  } finally {
    completing.delete(meta.id);
  }
}

/**
 * 放弃上传并删除会话目录。
 * @param id 会话 ID
 * @param actor 当前上传者
 * @returns 无
 */
export async function abortApkUpload(id: string, actor: string): Promise<void> {
  const meta = await readMeta(id);
  assertOwner(meta, actor);
  await fs.rm(uploadDir(meta.id), { recursive: true, force: true }).catch(() => undefined);
}
