import { assertSameOrigin } from "@/server/http/origin";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { clientKeyFrom, requireUploadActor } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { MAX_CHUNK_SIZE, putApkChunk } from "@/server/services/apk-upload.service";

/**
 * 上传单个分片。
 *
 * 请求体为分片二进制；X-Chunk-Sha256 头为客户端计算的分片摘要，
 * 服务端会重新计算并比对，通过后按摘要落盘并写入完成凭证。
 *
 * @param request HTTP 请求
 * @param context 路由参数，id 为会话 ID，index 为分片下标
 * @returns 最新会话状态
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; index: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);

    const limit = enforceRateLimit(`apk-upload-chunk:${clientKeyFrom(request)}`, 600, 60_000);
    if (!limit.allowed) {
      throw new AppError("RATE_LIMITED", "分片上传过于频繁，请稍后再试");
    }

    const { id, index } = await context.params;
    const { actor } = await requireUploadActor();

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_CHUNK_SIZE) {
      throw new AppError("FILE_TOO_LARGE", "分片体积超过上限，请减小分片后重试");
    }

    const buffer = Buffer.from(await request.arrayBuffer());
    if (buffer.length === 0) {
      throw new AppError("VALIDATION_FAILED", "分片内容为空");
    }

    const status = await putApkChunk({
      id,
      index: Number(index),
      data: buffer,
      actor,
      sha256: request.headers.get("x-chunk-sha256"),
    });

    return Response.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
