import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { storagePath, storageRoot } from "../infra/paths";
import { getEnv } from "../infra/env";

/** 存储子目录占用 */
export interface StorageBucket {
  /** 目录键，如 apks */
  key: string;
  /** 展示名称 */
  label: string;
  /** 占用字节数 */
  bytes: number;
  /** 文件数量 */
  files: number;
}

/** 服务器诊断数据 */
export interface ServerDiagnostics {
  /** 采样时间（ISO 字符串） */
  sampledAt: string;
  /** 存储目录所在磁盘的使用情况，无法读取时为 null */
  disk: { total: number; used: number; free: number; usagePercent: number } | null;
  /** 存储根目录绝对路径 */
  storageRoot: string;
  /** 各子目录占用 */
  buckets: StorageBucket[];
  /** 存储目录合计字节 */
  storageTotalBytes: number;
  /** 内存占用（字节） */
  memory: { rss: number; heapUsed: number; systemTotal: number; systemFree: number };
  /** 运行时信息 */
  runtime: {
    node: string;
    platform: string;
    arch: string;
    cpuCount: number;
    hostname: string;
    processUptime: number;
    systemUptime: number;
  };
  /** 数据库文件体积，非本地 SQLite 时为 null */
  database: { label: string; bytes: number | null; kind: "file" | "external" };
}

/**
 * 递归统计目录内的文件数量与总字节数。
 * @param dir 目录绝对路径
 * @returns 字节数与文件数，目录不存在时返回 0
 */
async function measureDirectory(dir: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return { bytes: 0, files: 0 };
  }

  for (const entry of entries) {
    const full = path.join(/*turbopackIgnore: true*/ dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await measureDirectory(full);
      bytes += nested.bytes;
      files += nested.files;
      continue;
    }
    if (!entry.isFile()) continue;
    try {
      const stat = await fs.stat(full);
      bytes += stat.size;
      files += 1;
    } catch {
      // 单个文件统计失败不影响整体结果
    }
  }

  return { bytes, files };
}

/**
 * 读取存储目录所在磁盘的容量信息。
 * @param dir 目录绝对路径
 * @returns 容量、已用、可用与使用率；读取失败返回 null
 */
async function measureDisk(
  dir: string,
): Promise<{ total: number; used: number; free: number; usagePercent: number } | null> {
  try {
    const stats = await fs.statfs(dir);
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bavail;
    const used = Math.max(0, total - free);
    return {
      total,
      used,
      free,
      usagePercent: total > 0 ? Math.round((used / total) * 1000) / 10 : 0,
    };
  } catch {
    return null;
  }
}

/**
 * 读取本地 SQLite 数据库文件体积。
 * Prisma 的相对路径以 schema.prisma 所在目录为基准，因此这里同样从 prisma 目录解析。
 * @returns 展示名称、字节数与数据库类型；非本地文件数据库时字节数为 null
 */
async function measureDatabase(): Promise<{
  label: string;
  bytes: number | null;
  kind: "file" | "external";
}> {
  const url = getEnv().DATABASE_URL;
  if (!url.startsWith("file:")) {
    return { label: "外部数据库", bytes: null, kind: "external" };
  }

  const raw = url.slice("file:".length);
  const filePath = path.isAbsolute(raw)
    ? raw
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), "prisma", raw);
  try {
    const stat = await fs.stat(filePath);
    return { label: filePath, bytes: stat.size, kind: "file" };
  } catch {
    return { label: filePath, bytes: null, kind: "file" };
  }
}

/**
 * 汇总服务器磁盘、存储占用、内存与运行时信息，供系统设置页展示。
 * @returns 服务器诊断数据
 */
export async function getServerDiagnostics(): Promise<ServerDiagnostics> {
  const root = storageRoot();
  const bucketConfig: Array<{ key: string; label: string }> = [
    { key: "apks", label: "安装包" },
    { key: "screenshots", label: "截图" },
    { key: "icons", label: "图标" },
    { key: "patches", label: "增量补丁" },
    { key: "tmp", label: "临时与暂存" },
  ];

  const [disk, database, ...buckets] = await Promise.all([
    measureDisk(root),
    measureDatabase(),
    ...bucketConfig.map(async (config) => {
      const measured = await measureDirectory(storagePath(config.key));
      return { key: config.key, label: config.label, ...measured };
    }),
  ]);

  const memoryUsage = process.memoryUsage();

  return {
    sampledAt: new Date().toISOString(),
    disk,
    storageRoot: root,
    buckets,
    storageTotalBytes: buckets.reduce((sum, bucket) => sum + bucket.bytes, 0),
    memory: {
      rss: memoryUsage.rss,
      heapUsed: memoryUsage.heapUsed,
      systemTotal: os.totalmem(),
      systemFree: os.freemem(),
    },
    runtime: {
      node: process.version,
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpuCount: os.cpus().length,
      hostname: os.hostname(),
      processUptime: Math.round(process.uptime()),
      systemUptime: Math.round(os.uptime()),
    },
    database,
  };
}
