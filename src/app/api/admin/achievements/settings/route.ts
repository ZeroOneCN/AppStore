import { achievementSwitchSchema } from "@/server/http/achievement-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { updateAchievementEnabled } from "@/server/services/settings.service";

/**
 * 切换成就系统总开关。
 * @param request HTTP 请求，body 为 { enabled }
 * @returns 开关状态
 */
export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementSwitchSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "开关字段不合法", parsed.error.issues);
    }

    const settings = await updateAchievementEnabled(parsed.data.enabled);
    await logAudit(
      session.username,
      "achievement.switch",
      "成就系统",
      parsed.data.enabled ? "已开启" : "已关闭",
    );
    return Response.json(
      { enabled: settings.achievementEnabled },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
