import { requireDeveloperSession } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { rotateApiKey } from "@/server/services/api-key.service";

/**
 * 一键轮换 API Key：吊销旧 Key 并返回一枚配置相同的新明文 Key。
 * 仅支持登录会话调用，避免 Key 自我复制。
 * @param _request HTTP 请求
 * @param context 路由参数，id 为待轮换的 Key ID
 * @returns 新明文 Key 与记录信息
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloperSession();
    const { id } = await context.params;
    const { key, record } = await rotateApiKey(session.sub, id);
    await logAudit(
      `dev:${session.username}`,
      "dev.apikey.rotate",
      record.name,
      `${record.prefix}，旧 Key ${id} 已吊销`,
    );
    return Response.json(
      { key, apiKey: record },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
