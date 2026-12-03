import { assertSameOrigin } from "@/server/http/origin";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { clientKeyFrom, requireUploadActor } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { initApkUpload } from "@/server/services/apk-upload.service";
import { getSiteSettings } from "@/server/services/settings.service";

/**
 * 初始化或恢复 APK 分片上传会话。
 *
 * 请求体：{ filename, fileSize, chunkSize?, sha256?, uploadId? }
 * 传入 uploadId 时校验文件信息一致后返回已完成分片，客户端只补传缺失部分。
 *
 * @param request HTTP 请求
 * @returns 会话状态（uploadId、chunkSize、totalChunks、received）
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);

    const limit = enforceRateLimit(`apk-upload-init:${clientKeyFrom(request)}`, 30, 60_000);
    if (!limit.allowed) {
      throw new AppError("RATE_LIMITED", "上传会话创建过于频繁，请稍后再试");
    }

    const { actor } = await requireUploadActor();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      throw new AppError("VALIDATION_FAILED", "请求体必须是 JSON");
    }

    const data = body as {
      filename?: unknown;
      fileSize?: unknown;
      chunkSize?: unknown;
      sha256?: unknown;
      uploadId?: unknown;
    };

    const { maxApkMb } = await getSiteSettings();
    const status = await initApkUpload({
      actor,
      filename: typeof data.filename === "string" ? data.filename : "app.apk",
      fileSize: Number(data.fileSize),
      chunkSize: Number(data.chunkSize),
      sha256: typeof data.sha256 === "string" ? data.sha256 : "",
      uploadId: typeof data.uploadId === "string" ? data.uploadId : undefined,
      maxBytes: maxApkMb * 1024 * 1024,
    });

    return Response.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
