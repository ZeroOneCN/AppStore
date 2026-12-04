import { appUpdateSchema } from "@/server/http/app-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { deleteApp, getAppById, updateApp } from "@/server/services/app.service";
import { logAudit } from "@/server/services/audit.service";
import { assertDeveloperCanReceiveApp } from "@/server/services/developer.service";
import { removeCollaborator } from "@/server/services/collaborator.service";

/**
 * 更新应用基本信息、可见性与置顶。
 * @param request HTTP 请求，body 为可选字段
 * @param context 路由参数
 * @returns 更新后的应用记录
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;

    const body: unknown = await request.json().catch(() => null);
    const parsed = appUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "应用字段不合法", parsed.error.issues);
    }

    // 归属变更时校验目标开发者的启用状态、应用额度与私有应用权限
    const current = await getAppById(id);
    const nextVisibility =
      parsed.data.visibility ?? (current.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC");
    const transferring =
      parsed.data.developerId !== undefined && parsed.data.developerId !== current.developerId;
    if (transferring) {
      await assertDeveloperCanReceiveApp(parsed.data.developerId ?? null, id, nextVisibility);
    }

    const app = await updateApp(id, parsed.data);
    await logAudit(session.username, "app.update", app.name, `字段：${Object.keys(parsed.data).join("、") || "无"}`);
    if (transferring) {
      // 新归属者若原本是协作者，移除协作记录避免同时以两种身份出现
      if (app.developerId) {
        await removeCollaborator(id, app.developerId).catch(() => undefined);
      }
      await logAudit(
        session.username,
        "app.transfer",
        app.name,
        `归属 ${current.developerId ?? "管理员"} → ${app.developerId ?? "管理员"}`,
      );
    }
    return Response.json(app, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 删除应用及其版本记录与磁盘文件。
 * @param _request HTTP 请求
 * @param context 路由参数
 * @returns 204 无内容
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const app = await deleteApp(id);
    await logAudit(session.username, "app.delete", app.name, `访问标识 /${app.slug}`);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
