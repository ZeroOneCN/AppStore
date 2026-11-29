import { connection } from "next/server";
import { requireAdmin } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { getAchievementUnlockDetail } from "@/server/services/achievement.service";

/**
 * 查询单个成就的解锁明细。
 * @param _request HTTP 请求
 * @param context 路由参数
 * @returns 解锁开发者列表
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();
  try {
    await requireAdmin();
    const { id } = await context.params;
    const detail = await getAchievementUnlockDetail(id);
    return Response.json(detail, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
