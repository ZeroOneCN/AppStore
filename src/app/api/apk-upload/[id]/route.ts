import { assertSameOrigin } from "@/server/http/origin";
import { requireUploadActor } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { abortApkUpload, getApkUploadStatus } from "@/server/services/apk-upload.service";

/**
 * 查询分片上传进度，用于断点续传。
 * @param _request HTTP 请求
 * @param context 路由参数，id 为上传会话 ID
 * @returns 会话状态
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const { actor } = await requireUploadActor();
    const status = await getApkUploadStatus(id, actor);
    return Response.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 放弃上传并删除已落盘的分片。
 * @param request HTTP 请求
 * @param context 路由参数，id 为上传会话 ID
 * @returns 删除结果
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const { actor } = await requireUploadActor();
    await abortApkUpload(id, actor);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
