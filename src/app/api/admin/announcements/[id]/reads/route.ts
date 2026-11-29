import { requireAdmin } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { getAnnouncementReadDetail } from "@/server/services/announcement.service";

/**
 * 公告已读明细（仅管理员）。
 * @param _request HTTP 请求
 * @param context 路由参数，包含公告 ID
 * @returns 已读统计与开发者列表
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const detail = await getAnnouncementReadDetail(id);
    return Response.json(detail, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
