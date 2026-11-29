import { achievementUpdateSchema } from "@/server/http/achievement-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { deleteAchievement, updateAchievement } from "@/server/services/achievement.service";
import { logAudit } from "@/server/services/audit.service";

/**
 * 更新成就配置。
 * @param request HTTP 请求，body 为可选字段
 * @param context 路由参数
 * @returns 更新后的成就
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "成就字段不合法", parsed.error.issues);
    }

    const item = await updateAchievement(id, parsed.data);
    await logAudit(
      session.username,
      "achievement.update",
      item.name,
      Object.keys(parsed.data).join("、") || "无",
    );
    return Response.json(item, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 删除成就及其解锁记录。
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
    const item = await deleteAchievement(id);
    await logAudit(session.username, "achievement.delete", item.name);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
