import { assertSameOrigin } from "@/server/http/origin";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { clientKeyFrom, requireUploadActor } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { completeApkUpload } from "@/server/services/apk-upload.service";
import { getSiteSettings } from "@/server/services/settings.service";

/**
 * 完成分片上传：合并分片、校验整文件摘要，并交给暂存解析流程。
 *
 * 缺少分片时返回 400，details.missing 给出需要补传的下标。
 *
 * @param request HTTP 请求
 * @param context 路由参数，id 为会话 ID
 * @returns 暂存 token、解析结果与图标候选
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);

    const limit = enforceRateLimit(`apk-upload-complete:${clientKeyFrom(request)}`, 20, 60_000);
    if (!limit.allowed) {
      throw new AppError("RATE_LIMITED", "完成上传过于频繁，请稍后再试");
    }

    const { id } = await context.params;
    const { actor } = await requireUploadActor();
    const { maxApkMb } = await getSiteSettings();
    const staged = await completeApkUpload({
      id,
      actor,
      maxBytes: maxApkMb * 1024 * 1024,
    });

    return Response.json(staged, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
