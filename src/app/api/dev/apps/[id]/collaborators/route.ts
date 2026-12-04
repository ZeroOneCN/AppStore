import { requireDeveloperApp, requireDeveloperWriteApp } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import {
  addCollaborator,
  listCollaborators,
  removeCollaborator,
} from "@/server/services/collaborator.service";
import { getDeveloperAppAccess } from "@/server/services/developer.service";
import type { CollaboratorRole } from "@/server/infra/constants";

/** 动态路由参数 */
type RouteParams = Promise<{ id: string }>;

/**
 * 解析协作者请求体。
 * @param payload 原始 JSON 数据
 * @returns 开发者标识与角色
 * @throws AppError 请求体非法时抛出
 */
function parseBody(payload: unknown): { developer: string; role: CollaboratorRole } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("VALIDATION_FAILED", "请求体需为 JSON 对象");
  }
  const body = payload as Record<string, unknown>;
  if (typeof body.developer !== "string" || !body.developer.trim()) {
    throw new AppError("VALIDATION_FAILED", "developer 必须为开发者 ID 或用户名");
  }
  const role = body.role === "VIEWER" ? "VIEWER" : "EDITOR";
  return { developer: body.developer, role };
}

/**
 * 查询自己应用或协作应用的协作者列表。
 * @param _request HTTP 请求
 * @param context 路由参数
 * @returns 协作者列表
 */
export async function GET(
  _request: Request,
  context: { params: RouteParams },
): Promise<Response> {
  try {
    const { id } = await context.params;
    await requireDeveloperApp(id);
    const collaborators = await listCollaborators(id);
    return Response.json({ collaborators }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 添加或更新协作者，仅应用归属者可操作。
 * @param request HTTP 请求，JSON 请求体 { developer, role? }
 * @param context 路由参数
 * @returns 协作者条目
 */
export async function POST(
  request: Request,
  context: { params: RouteParams },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const { session } = await requireDeveloperWriteApp(id);
    const access = await getDeveloperAppAccess(id, session.sub);
    if (access.role !== "OWNER") {
      throw new AppError("FORBIDDEN", "仅应用归属者可管理协作者");
    }

    const { developer, role } = parseBody(await request.json().catch(() => null));
    const collaborator = await addCollaborator(id, developer, role);
    await logAudit(
      `dev:${session.username}`,
      "app.collaborator.add",
      `应用 ${id}`,
      `${collaborator.username}（${collaborator.role}）`,
    );
    return Response.json(collaborator, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 移除协作者，仅应用归属者可操作。
 * @param request HTTP 请求，query 参数 developer 为开发者 ID 或用户名
 * @param context 路由参数
 * @returns 204 无内容
 */
export async function DELETE(
  request: Request,
  context: { params: RouteParams },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const { session } = await requireDeveloperWriteApp(id);
    const access = await getDeveloperAppAccess(id, session.sub);
    if (access.role !== "OWNER") {
      throw new AppError("FORBIDDEN", "仅应用归属者可管理协作者");
    }

    const developer = new URL(request.url).searchParams.get("developer");
    if (!developer) throw new AppError("VALIDATION_FAILED", "缺少 developer 参数");

    await removeCollaborator(id, developer);
    await logAudit(`dev:${session.username}`, "app.collaborator.remove", `应用 ${id}`, developer);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
