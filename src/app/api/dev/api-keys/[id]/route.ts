import { requireDeveloperSession } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { revokeApiKey } from "@/server/services/api-key.service";

/**
 * 吊销指定 API Key，吊销后立即失效。
 * @param _request HTTP 请求
 * @param context 路由参数，id 为 Key ID
 * @returns 204 无内容
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloperSession();
    const { id } = await context.params;
    await revokeApiKey(session.sub, id);
    await logAudit(`dev:${session.username}`, "dev.apikey.revoke", `Key ${id}`, "");
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
