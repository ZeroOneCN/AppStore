import { achievementGrantSchema } from "@/server/http/achievement-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { grantAchievement, revokeAchievement } from "@/server/services/achievement.service";
import { logAudit } from "@/server/services/audit.service";

/**
 * 手动给开发者发放成就。
 * @param request HTTP 请求，body 为 { developerId }
 * @param context 路由参数
 * @returns 204 无内容
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementGrantSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "发放字段不合法", parsed.error.issues);
    }

    await grantAchievement(id, parsed.data.developerId);
    await logAudit(session.username, "achievement.grant", "成就发放", parsed.data.developerId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 收回开发者已解锁的成就。
 * @param request HTTP 请求，body 为 { developerId }
 * @param context 路由参数
 * @returns 204 无内容
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementGrantSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "收回字段不合法", parsed.error.issues);
    }

    await revokeAchievement(id, parsed.data.developerId);
    await logAudit(session.username, "achievement.revoke", "成就收回", parsed.data.developerId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
