import { requireDeveloperSession } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { createApiKey, listApiKeys } from "@/server/services/api-key.service";

/**
 * 列出当前开发者持有的 API Key（不含明文）。
 * @returns Key 列表
 */
export async function GET(): Promise<Response> {
  try {
    const session = await requireDeveloperSession();
    const keys = await listApiKeys(session.sub);
    return Response.json({ keys }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 签发一枚 API Key，明文仅在本响应中返回一次。
 * @param request HTTP 请求，JSON 请求体 { name: string, scope?: "FULL" | "READ" }
 * @returns 明文 Key 与记录信息
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireDeveloperSession();
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new AppError("VALIDATION_FAILED", "请求体需为 JSON 对象");
    }
    const name = (payload as Record<string, unknown>).name;
    if (typeof name !== "string") {
      throw new AppError("VALIDATION_FAILED", "name 必须为字符串");
    }
    const rawScope = (payload as Record<string, unknown>).scope;
    if (rawScope !== undefined && rawScope !== "FULL" && rawScope !== "READ") {
      throw new AppError("VALIDATION_FAILED", "scope 仅支持 FULL 或 READ");
    }

    const { key, record } = await createApiKey(session.sub, name, rawScope ?? "FULL");
    await logAudit(
      `dev:${session.username}`,
      "dev.apikey.create",
      record.name,
      `${record.prefix}，权限 ${record.scope}`,
    );

    return Response.json(
      { key, apiKey: record },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
