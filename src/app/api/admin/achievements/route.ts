import { connection } from "next/server";
import { achievementCreateSchema } from "@/server/http/achievement-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { createAchievement, listAchievementsForAdmin } from "@/server/services/achievement.service";
import { logAudit } from "@/server/services/audit.service";

/**
 * 管理员成就列表，附带每个成就的解锁人数。
 * @returns 成就数组
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await requireAdmin();
    const items = await listAchievementsForAdmin();
    return Response.json(
      { total: items.length, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 新建成就。
 * @param request HTTP 请求，body 为成就配置
 * @returns 新建的成就
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();
    const body: unknown = await request.json().catch(() => null);
    const parsed = achievementCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "成就字段不合法", parsed.error.issues);
    }

    const item = await createAchievement(parsed.data);
    await logAudit(
      session.username,
      "achievement.create",
      item.name,
      `指标 ${item.metric} · 阈值 ${item.threshold}`,
    );
    return Response.json(item, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
