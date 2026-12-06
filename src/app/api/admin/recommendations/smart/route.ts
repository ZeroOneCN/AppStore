import { connection } from "next/server";
import { z } from "zod";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { requireAdmin } from "@/server/http/session";
import { logAudit } from "@/server/services/audit.service";
import { getRankingConfig, RANKING_LISTS } from "@/server/services/recommendation.service";
import { applySmartRanking } from "@/server/services/smart-recommendation.service";

/** 榜单键枚举 */
const rankingKeySchema = z.enum(
  RANKING_LISTS.map((item) => item.key) as [string, ...string[]],
);

/** 智能排榜请求体 */
const smartSchema = z.object({
  list: rankingKeySchema.optional().default("FEATURED"),
  /** fill 保留人工槽位只补空位，replace 完全按算法重排 */
  mode: z.enum(["fill", "replace"]).optional().default("fill"),
});

/**
 * 按潮汐指数生成并应用智能排榜。
 * @param request HTTP 请求，body 为 { list, mode }
 * @returns 保存后的槽位与本次选中的应用
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  try {
    const session = await requireAdmin();

    const body: unknown = await request.json().catch(() => null);
    const parsed = smartSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "智能推荐参数不合法", parsed.error.issues);
    }

    const config = getRankingConfig(parsed.data.list);
    const { slots, result } = await applySmartRanking(config.key, parsed.data.mode);

    const summary = slots
      .map((slot) => `${slot.position}. ${slot.app?.name ?? "空"}`)
      .join("，");
    await logAudit(
      session.username,
      "recommendation.smart",
      config.title,
      `${parsed.data.mode === "fill" ? "智能补位" : "整榜重排"}：${summary}`,
    );

    return Response.json(
      { slots, picks: result.picks, mode: result.mode },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
