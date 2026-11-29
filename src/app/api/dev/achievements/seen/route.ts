import { achievementSeenSchema } from "@/server/http/achievement-schema";
import { requireDeveloper } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { markAchievementsSeen } from "@/server/services/achievement.service";

/**
 * 开发者批量标记成就弹窗已展示，避免重复弹出。
 * @param request HTTP 请求，body 为 { ids }
 * @returns 标记数量
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireDeveloper();
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementSeenSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "通知字段不合法", parsed.error.issues);
    }

    const count = await markAchievementsSeen(session.sub, parsed.data.ids);
    return Response.json({ count }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
