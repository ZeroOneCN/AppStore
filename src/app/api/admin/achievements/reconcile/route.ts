import { requireAdmin } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { reconcileAchievements } from "@/server/services/achievement.service";
import { logAudit } from "@/server/services/audit.service";

/**
 * 手动触发全员成就判定，补齐「数据已达标但未发放」的记录。
 * 已解锁的成就不重复写入，仅补发仍缺失的条目。
 * @returns 参与判定的开发者数量与本次新发放数量
 */
export async function POST(): Promise<Response> {
  try {
    const session = await requireAdmin();
    const result = await reconcileAchievements();
    await logAudit(
      session.username,
      "achievement.reconcile",
      "全员判定",
      `开发者 ${result.developers} 位 · 新发放 ${result.granted} 个`,
    );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
