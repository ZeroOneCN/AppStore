import { connection } from "next/server";
import { z } from "zod";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { requireAdmin } from "@/server/http/session";
import { logAudit } from "@/server/services/audit.service";
import {
  getRankingBoard,
  getRankingConfig,
  getRankingSlots,
  listRecommendationOptions,
  RANKING_LISTS,
  setRankingSlots,
} from "@/server/services/recommendation.service";

/** 榜单键枚举 */
const rankingKeySchema = z.enum(
  RANKING_LISTS.map((item) => item.key) as [string, ...string[]],
);

/** 推荐位保存请求体 */
const recommendationSchema = z.object({
  list: rankingKeySchema.optional().default("FEATURED"),
  appIds: z.array(z.string().trim().min(1).nullable()).max(10),
});

/**
 * 查询三个榜单的槽位与可选应用。
 * @returns 榜单、精品推荐槽位（兼容旧字段）与选项
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await requireAdmin();
    const [lists, slots, options] = await Promise.all([
      getRankingBoard(),
      getRankingSlots("FEATURED"),
      listRecommendationOptions(),
    ]);
    return Response.json(
      { lists, slots, options },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 保存某个榜单的人工排序。
 * @param request HTTP 请求，body 为 { list, appIds }
 * @returns 保存后的槽位
 */
export async function PUT(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();

    const body: unknown = await request.json().catch(() => null);
    const parsed = recommendationSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "推荐位参数不合法", parsed.error.issues);
    }

    const config = getRankingConfig(parsed.data.list);
    const slots = await setRankingSlots(config.key, parsed.data.appIds);
    const summary = slots
      .map((slot) => `${slot.position}. ${slot.app?.name ?? "空"}`)
      .join("，");
    await logAudit(session.username, "recommendation.update", config.title, summary);

    return Response.json({ slots }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
