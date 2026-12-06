import { connection } from "next/server";
import { z } from "zod";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { getRankingApps, getRankingConfig, RANKING_LISTS } from "@/server/services/recommendation.service";

/** 榜单键枚举 */
const listSchema = z.enum(RANKING_LISTS.map((item) => item.key) as [string, ...string[]]);

/**
 * 公开榜单接口：供 APP 客户端读取精品推荐、热门榜单与编辑精选。
 * 榜单顺序由后台人工干预 + 算法补齐共同决定，仅返回公开应用。
 * @param request HTTP 请求，查询参数 list 缺省为 FEATURED
 * @returns 榜单标题与固定长度的应用卡片
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const params = new URL(request.url).searchParams;
    const parsed = listSchema.safeParse(params.get("list") ?? "FEATURED");
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "list 仅支持 FEATURED、HOT、EDITOR");
    }

    const config = getRankingConfig(parsed.data);
    const items = await getRankingApps(config.key);
    return Response.json(
      {
        list: config.key,
        title: config.title,
        description: config.description,
        items,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
