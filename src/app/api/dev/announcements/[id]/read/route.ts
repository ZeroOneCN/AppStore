import { requireDeveloper } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { markAnnouncementRead } from "@/server/services/announcement.service";

/**
 * 开发者标记公告已读。
 * @param _request HTTP 请求
 * @param context 路由参数，包含公告 ID
 * @returns 已读时间
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloper();
    const { id } = await context.params;
    const result = await markAnnouncementRead(id, session.sub);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
