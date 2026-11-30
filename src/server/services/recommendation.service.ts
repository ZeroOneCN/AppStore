import { prisma } from "../db";
import { AppError } from "../infra/errors";

/** APP 首页推荐位数量，与客户端轮播卡片数一致 */
export const RECOMMEND_SLOT_COUNT = 4;

/** 推荐位槽位 */
export interface RecommendationSlot {
  /** 位置序号，从 1 开始 */
  position: number;
  app: { id: string; slug: string; name: string } | null;
}

/** 可加入推荐位的应用选项 */
export interface RecommendationOption {
  id: string;
  slug: string;
  name: string;
  pinned: boolean;
}

/**
 * 查询 APP 首页推荐位，按 1-4 补齐空位。
 * @returns 固定长度的推荐位数组
 */
export async function getRecommendationSlots(): Promise<RecommendationSlot[]> {
  const rows = await prisma.app.findMany({
    where: { recommendPosition: { not: null } },
    select: { id: true, slug: true, name: true, recommendPosition: true },
    orderBy: { recommendPosition: "asc" },
  });

  return Array.from({ length: RECOMMEND_SLOT_COUNT }, (_, index) => {
    const position = index + 1;
    const row = rows.find((item) => item.recommendPosition === position);
    return {
      position,
      app: row ? { id: row.id, slug: row.slug, name: row.name } : null,
    };
  });
}

/**
 * 查询可设置为推荐位的应用列表，仅包含公开应用。
 * @returns 按名称排序的应用选项
 */
export async function listRecommendationOptions(): Promise<RecommendationOption[]> {
  return prisma.app.findMany({
    where: { visibility: "PUBLIC" },
    select: { id: true, slug: true, name: true, pinned: true },
    orderBy: [{ name: "asc" }],
  });
}

/**
 * 保存推荐位：空字符串或 null 表示该位置留空。
 * 整个推荐位集合一次性替换，避免残留旧位置。
 * @param appIds 长度为 4 的应用 ID 数组，元素可为 null
 * @returns 保存后的推荐位
 * @throws AppError 数量不符、应用重复或不存在时抛出 VALIDATION_FAILED
 */
export async function setRecommendationSlots(
  appIds: Array<string | null>,
): Promise<RecommendationSlot[]> {
  if (appIds.length !== RECOMMEND_SLOT_COUNT) {
    throw new AppError("VALIDATION_FAILED", `推荐位需为 ${RECOMMEND_SLOT_COUNT} 个`);
  }

  const selected = appIds.filter((id): id is string => Boolean(id));
  if (new Set(selected).size !== selected.length) {
    throw new AppError("VALIDATION_FAILED", "同一应用不能重复占用推荐位");
  }
  if (selected.length > 0) {
    const existing = await prisma.app.count({
      where: { id: { in: selected }, visibility: "PUBLIC" },
    });
    if (existing !== selected.length) {
      throw new AppError(
        "VALIDATION_FAILED",
        "所选应用不存在、未公开或已被删除",
      );
    }
  }

  await prisma.$transaction([
    prisma.app.updateMany({
      where: { recommendPosition: { not: null } },
      data: { recommendPosition: null },
    }),
    ...appIds.flatMap((id, index) =>
      id
        ? [prisma.app.update({ where: { id }, data: { recommendPosition: index + 1 } })]
        : [],
    ),
  ]);

  return getRecommendationSlots();
}
