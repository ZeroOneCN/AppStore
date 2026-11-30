import { connection } from "next/server";
import { z } from "zod";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { requireAdmin } from "@/server/http/session";
import { logAudit } from "@/server/services/audit.service";
import {
  getRecommendationSlots,
  listRecommendationOptions,
  RECOMMEND_SLOT_COUNT,
  setRecommendationSlots,
} from "@/server/services/recommendation.service";

/** 推荐位保存请求体 */
const recommendationSchema = z.object({
  appIds: z.array(z.string().trim().min(1).nullable()).length(RECOMMEND_SLOT_COUNT),
});

/**
 * 查询 APP 首页推荐位与可选应用。
 * @returns 推荐位与选项
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await requireAdmin();
    const [slots, options] = await Promise.all([
      getRecommendationSlots(),
      listRecommendationOptions(),
    ]);
    return Response.json({ slots, options }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 保存 APP 首页推荐位。
 * @param request HTTP 请求，body 为长度 4 的 appIds 数组
 * @returns 保存后的推荐位
 */
export async function PUT(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();

    const body: unknown = await request.json().catch(() => null);
    const parsed = recommendationSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "推荐位参数不合法", parsed.error.issues);
    }

    const slots = await setRecommendationSlots(parsed.data.appIds);
    const summary = slots
      .map((slot) => `${slot.position}. ${slot.app?.name ?? "空"}`)
      .join("，");
    await logAudit(session.username, "recommendation.update", "APP 首页推荐位", summary);

    return Response.json({ slots }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
