/** 分片大小：5 MB，与服务端默认值一致 */
export const APK_CHUNK_SIZE = 5 * 1024 * 1024;

/** 并发上传分片数：弱网下 3 路足够跑满带宽，又不至于把小水管挤死 */
const CONCURRENCY = 3;

/** 单片最大重试次数 */
const MAX_RETRIES = 3;

/** 续传会话在 localStorage 中的键前缀 */
const STORAGE_PREFIX = "appstore:apk-upload:";

/** 初始化接口返回 */
interface UploadInit {
  uploadId: string;
  filename: string;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  received: number[];
  uploadedBytes: number;
}

/** 进度回调参数 */
export interface ChunkedUploadProgress {
  /** 0-99，完成由调用方置 100 */
  percent: number;
  uploadedChunks: number;
  totalChunks: number;
  uploadedBytes: number;
  fileSize: number;
}

/** 带 HTTP 状态的上传错误，便于区分可重试与不可重试 */
class UploadError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "UploadError";
    this.status = status;
    this.details = details;
  }
}

/**
 * 读取接口错误信息。
 * @param response 失败响应
 * @param fallback 兜底文案
 * @returns 错误对象
 */
async function toUploadError(response: Response, fallback: string): Promise<UploadError> {
  const data = (await response.json().catch(() => null)) as
    | { error?: { message?: string; details?: unknown } }
    | null;
  return new UploadError(data?.error?.message ?? fallback, response.status, data?.error?.details);
}

/**
 * 计算 ArrayBuffer 的 SHA-256。
 *
 * 非安全上下文（如局域网 http 访问）没有 crypto.subtle，此时返回空字符串，
 * 由服务端自行计算分片摘要，上传仍可继续。
 *
 * @param buffer 分片内容
 * @returns 十六进制摘要或空字符串
 */
async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) return "";
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * 延时。
 * @param ms 毫秒
 * @returns Promise
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 并发执行任务，保持固定并发数。
 * @param items 任务参数
 * @param limit 并发上限
 * @param worker 单项执行函数
 * @returns 全部完成
 */
async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

/**
 * 判断错误是否值得重试：网络异常、429 与 5xx 重试，其余 4xx 直接失败。
 * @param error 捕获的错误
 * @returns 可重试返回 true
 */
function isRetryable(error: unknown): boolean {
  if (!(error instanceof UploadError)) return true;
  return error.status === 429 || error.status >= 500;
}

/**
 * 带指数退避的重试。
 * @param task 执行函数
 * @returns 执行结果
 */
async function withRetry<T>(task: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === MAX_RETRIES - 1) throw error;
      await delay(400 * 2 ** attempt);
    }
  }
  throw lastError;
}

/**
 * 读取本地保存的续传会话 ID。
 * @param key localStorage 键
 * @returns 会话 ID 或空字符串
 */
function readResumeId(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/**
 * 保存续传会话 ID。
 * @param key localStorage 键
 * @param uploadId 会话 ID
 * @returns 无
 */
function saveResumeId(key: string, uploadId: string): void {
  try {
    localStorage.setItem(key, uploadId);
  } catch {
    // 隐私模式禁用存储时忽略，续传能力降级为当前页面有效
  }
}

/**
 * 清除续传会话。
 * @param key localStorage 键
 * @returns 无
 */
function clearResumeId(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // 忽略
  }
}

/**
 * 初始化会话；resumeId 失效时返回 null，由调用方重新创建。
 * @param file 待上传文件
 * @param resumeId 上次的会话 ID
 * @returns 会话信息或 null
 */
async function initUpload(file: File, resumeId?: string): Promise<UploadInit | null> {
  const response = await fetch("/api/apk-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      fileSize: file.size,
      chunkSize: APK_CHUNK_SIZE,
      uploadId: resumeId || undefined,
    }),
  });

  if (resumeId && (response.status === 400 || response.status === 404)) return null;
  if (!response.ok) throw await toUploadError(response, "创建上传会话失败，请稍后重试");
  return (await response.json()) as UploadInit;
}

/**
 * 上传单个分片。
 * @param uploadId 会话 ID
 * @param index 分片下标
 * @param data 分片内容
 * @returns 无
 */
async function putChunk(uploadId: string, index: number, data: ArrayBuffer): Promise<void> {
  const hash = await sha256Hex(data);
  const response = await fetch(`/api/apk-upload/${uploadId}/chunks/${index}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/octet-stream",
      ...(hash ? { "X-Chunk-Sha256": hash } : {}),
    },
    body: data,
  });
  if (!response.ok) {
    throw await toUploadError(response, `第 ${index + 1} 片上传失败，请重试`);
  }
}

/**
 * 分片上传 APK：5 MB 一片，逐片校验，断线或刷新后只补传缺失分片。
 *
 * 流程：初始化/恢复会话 → 读取已完成分片 → 并发上传缺失分片 → 合并并解析。
 * 上传会话 ID 按「文件名 + 大小 + 修改时间」存在 localStorage，同一文件再次选择即可续传。
 *
 * @param file 浏览器 File 对象
 * @param options 进度回调
 * @returns 完成接口返回的暂存结果（StageResponse）
 */
export async function uploadApkInChunks<T>(
  file: File,
  options: { onProgress?: (progress: ChunkedUploadProgress) => void } = {},
): Promise<T> {
  if (file.size <= 0) throw new UploadError("文件为空，请重新选择安装包", 400);

  const storageKey = `${STORAGE_PREFIX}${file.name}:${file.size}:${file.lastModified}`;
  const resumeId = readResumeId(storageKey);

  // 先用上次的会话 ID 恢复；会话过期或文件变化时 initUpload 返回 null，重新创建
  const resumed = await initUpload(file, resumeId || undefined);
  if (!resumed && resumeId) clearResumeId(storageKey);
  const session = resumed ?? (await initUpload(file));
  if (!session) throw new UploadError("创建上传会话失败，请稍后重试", 500);
  saveResumeId(storageKey, session.uploadId);

  const chunkSize = session.chunkSize || APK_CHUNK_SIZE;
  const received = new Set(session.received);
  let uploadedBytes = session.uploadedBytes;
  const totalChunks = session.totalChunks;

  const report = () => {
    if (!options.onProgress) return;
    options.onProgress({
      percent: Math.min(99, Math.floor((uploadedBytes / file.size) * 100)),
      uploadedChunks: received.size,
      totalChunks,
      uploadedBytes,
      fileSize: file.size,
    });
  };
  report();

  const uploadMissing = async () => {
    const missing: number[] = [];
    for (let index = 0; index < totalChunks; index += 1) {
      if (!received.has(index)) missing.push(index);
    }

    await runPool(missing, CONCURRENCY, async (index) => {
      const start = index * chunkSize;
      const end = Math.min(start + chunkSize, file.size);
      const data = await file.slice(start, end).arrayBuffer();

      await withRetry(() => putChunk(session.uploadId, index, data));

      if (!received.has(index)) {
        received.add(index);
        uploadedBytes += end - start;
        report();
      }
    });
  };

  await uploadMissing();

  const complete = async (): Promise<Response> => {
    return fetch(`/api/apk-upload/${session.uploadId}/complete`, { method: "POST" });
  };

  let response = await complete();
  if (!response.ok) {
    const error = await toUploadError(response, "合并分片失败，请稍后重试");
    // 服务端报告缺片时补传一次再合并，覆盖极端网络下的丢片
    const missing = (error.details as { missing?: unknown } | undefined)?.missing;
    if (response.status === 400 && Array.isArray(missing) && missing.length > 0) {
      await uploadMissing();
      response = await complete();
      if (!response.ok) throw await toUploadError(response, "合并分片失败，请稍后重试");
    } else {
      throw error;
    }
  }

  const result = (await response.json()) as T;
  clearResumeId(storageKey);
  options.onProgress?.({
    percent: 100,
    uploadedChunks: totalChunks,
    totalChunks,
    uploadedBytes: file.size,
    fileSize: file.size,
  });
  return result;
}
