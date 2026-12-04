import { connection } from "next/server";
import { devAppCreateSchema } from "@/server/http/dev-app-schema";
import { requireDeveloper, requireDeveloperWrite } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { createDeveloperApp, listDeveloperApps } from "@/server/services/developer.service";

/**
 * 当前开发者名下的应用列表。
 * @returns 应用卡片数组
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    const session = await requireDeveloper();
    const items = await listDeveloperApps(session.sub);
    // 应用范围 Key 只返回被授权的那个应用，避免越权枚举
    const scoped = session.appId ? items.filter((item) => item.id === session.appId) : items;
    return Response.json(
      { total: scoped.length, items: scoped },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 开发者创建自己的应用。
 * @param request HTTP 请求，body 为应用字段
 * @returns 新建的应用记录
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireDeveloperWrite();
    if (session.appId) {
      throw new AppError("FORBIDDEN", "应用范围 Key 不能创建新应用");
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = devAppCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "应用字段不合法", parsed.error.issues);
    }

    const app = await createDeveloperApp(session.sub, parsed.data);
    await logAudit(
      `dev:${session.username}`,
      "dev.app.create",
      app.name,
      `访问标识 /${app.slug}`,
    );
    return Response.json(app, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
