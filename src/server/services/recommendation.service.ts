import type { Prisma } from "@prisma/client";
import type { AppCardDto } from "./app.service";
import { listPublicApps } from "./app.service";
import { prisma } from "../db";
import { AppError } from "../infra/errors";

/** 榜单键 */
export type RankingList = "FEATURED" | "HOT" | "EDITOR";

/** 榜单配置 */
export interface RankingConfig {
  /** 榜单键 */
  key: RankingList;
  /** 榜单名称 */
  title: string;
  /** 榜单说明 */
  description: string;
  /** 榜单位数量 */
  count: number;
  /** 人工干预字段 */
  field: "recommendPosition" | "hotPosition" | "editorPosition";
  /** 未人工干预时的排列规则说明 */
  algorithm: string;
}

/** APP 首页精品推荐位数量，与客户端轮播卡片数一致 */
export const RECOMMEND_SLOT_COUNT = 6;

/** 三个榜单的固定配置 */
export const RANKING_LISTS: RankingConfig[] = [
  {
    key: "FEATURED",
    title: "精品推荐",
    description: "APP 首页轮播位，客户端展示 6 张卡片",
    count: RECOMMEND_SLOT_COUNT,
    field: "recommendPosition",
    algorithm: "留空位按「置顶优先、下载量高」自动补齐",
  },
  {
    key: "HOT",
    title: "热门榜单",
    description: "按下载量排序的榜单，可手动把重点应用提前",
    count: 10,
    field: "hotPosition",
    algorithm: "未干预时按累计下载量从高到低排列",
  },
  {
    key: "EDITOR",
    title: "编辑精选",
    description: "编辑人工挑选的 6 个作品，展示在 Web 首页",
    count: 6,
    field: "editorPosition",
    algorithm: "留空位按「最新发布优先」自动补齐",
  },
];

/** 推荐位槽位 */
export interface RecommendationSlot {
  /** 位置序号，从 1 开始 */
  position: number;
  app: { id: string; slug: string; name: string } | null;
}

/** 可加入榜单的应用选项 */
export interface RecommendationOption {
  id: string;
  slug: string;
  name: string;
  pinned: boolean;
}

/** 榜单配置 + 当前人工槽位 */
export interface RankingBoardEntry extends RankingConfig {
  slots: RecommendationSlot[];
}

/**
 * 按榜单键读取配置。
 * @param key 榜单键，非法值回退到精品推荐
 * @returns 榜单配置
 */
export function getRankingConfig(key?: string): RankingConfig {
  return RANKING_LISTS.find((item) => item.key === key) ?? RANKING_LISTS[0];
}

/**
 * 生成清空某个榜单人工序号的语句。
 * 只用原生 SQL 更新序号字段，避免 Prisma 顺带刷新 App.updatedAt，
 * 保证编辑推荐位不会影响「应用管理」按上传/更新时间排序。
 * @param field 序号字段
 * @returns 可放入事务的语句
 */
function clearRankingQuery(field: RankingConfig["field"]): Prisma.PrismaPromise<number> {
  if (field === "hotPosition") {
    return prisma.$executeRaw`UPDATE "App" SET "hotPosition" = NULL WHERE "hotPosition" IS NOT NULL`;
  }
  if (field === "editorPosition") {
    return prisma.$executeRaw`UPDATE "App" SET "editorPosition" = NULL WHERE "editorPosition" IS NOT NULL`;
  }
  return prisma.$executeRaw`UPDATE "App" SET "recommendPosition" = NULL WHERE "recommendPosition" IS NOT NULL`;
}

/**
 * 生成写入某个榜单序号的语句。
 * @param field 序号字段
 * @param id 应用 ID
 * @param position 序号
 * @returns 可放入事务的语句
 */
function assignRankingQuery(
  field: RankingConfig["field"],
  id: string,
  position: number,
): Prisma.PrismaPromise<number> {
  if (field === "hotPosition") {
    return prisma.$executeRaw`UPDATE "App" SET "hotPosition" = ${position} WHERE "id" = ${id}`;
  }
  if (field === "editorPosition") {
    return prisma.$executeRaw`UPDATE "App" SET "editorPosition" = ${position} WHERE "id" = ${id}`;
  }
  return prisma.$executeRaw`UPDATE "App" SET "recommendPosition" = ${position} WHERE "id" = ${id}`;
}

/**
 * 查询某个榜单的人工槽位，按数量补齐空位。
 * @param list 榜单键
 * @returns 固定长度的槽位数组
 */
export async function getRankingSlots(list: RankingList = "FEATURED"): Promise<RecommendationSlot[]> {
  const config = getRankingConfig(list);
  const rows = await prisma.app.findMany({
    where: { [config.field]: { not: null } } as Prisma.AppWhereInput,
    select: { id: true, slug: true, name: true, recommendPosition: true, hotPosition: true, editorPosition: true },
  });

  return Array.from({ length: config.count }, (_, index) => {
    const position = index + 1;
    const row = rows.find(
      (item) =>
        (config.field === "hotPosition"
          ? item.hotPosition
          : config.field === "editorPosition"
            ? item.editorPosition
            : item.recommendPosition) === position,
    );
    return {
      position,
      app: row ? { id: row.id, slug: row.slug, name: row.name } : null,
    };
  });
}

/**
 * 查询可加入榜单的应用，仅包含公开应用。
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
 * 保存某个榜单：空字符串或 null 表示该位置留空。
 * 整个榜单一次性替换，避免残留旧序号；写入使用原生 SQL，不改变应用更新时间。
 * @param list 榜单键
 * @param appIds 与榜单位数等长的应用 ID 数组，元素可为 null
 * @returns 保存后的槽位
 * @throws AppError 数量不符、应用重复或不可见时抛出 VALIDATION_FAILED
 */
export async function setRankingSlots(
  list: RankingList,
  appIds: Array<string | null>,
): Promise<RecommendationSlot[]> {
  const config = getRankingConfig(list);
  if (appIds.length !== config.count) {
    throw new AppError("VALIDATION_FAILED", `${config.title}需为 ${config.count} 个位置`);
  }

  const selected = appIds.filter((id): id is string => Boolean(id));
  if (new Set(selected).size !== selected.length) {
    throw new AppError("VALIDATION_FAILED", "同一应用不能重复占用榜单位置");
  }
  if (selected.length > 0) {
    const existing = await prisma.app.count({
      where: { id: { in: selected }, visibility: "PUBLIC" },
    });
    if (existing !== selected.length) {
      throw new AppError("VALIDATION_FAILED", "所选应用不存在、未公开或已被删除");
    }
  }

  const assignments = appIds
    .map((id, index) => ({ id, position: index + 1 }))
    .filter((item): item is { id: string; position: number } => Boolean(item.id));

  await prisma.$transaction([
    clearRankingQuery(config.field),
    ...assignments.map((item) => assignRankingQuery(config.field, item.id, item.position)),
  ]);

  return getRankingSlots(config.key);
}

/**
 * 读取三个榜单的槽位，供后台一次渲染。
 * @returns 榜单配置与槽位
 */
export async function getRankingBoard(): Promise<RankingBoardEntry[]> {
  return Promise.all(
    RANKING_LISTS.map(async (config) => ({
      ...config,
      slots: await getRankingSlots(config.key),
    })),
  );
}

/**
 * 解析榜单最终展示顺序：人工指定优先，空位按算法补齐。
 * 算法口径：热门榜单按下载量，精品推荐与编辑精选按最新发布（置顶始终优先）。
 * @param list 榜单键
 * @returns 榜单内的应用卡片
 */
export async function getRankingApps(list: RankingList = "FEATURED"): Promise<AppCardDto[]> {
  const config = getRankingConfig(list);
  const apps = await listPublicApps({ sort: config.key === "HOT" ? "downloads" : "recent" });
  const rows = await prisma.app.findMany({
    where: { visibility: "PUBLIC" },
    select: { id: true, recommendPosition: true, hotPosition: true, editorPosition: true },
  });

  const byId = new Map(apps.map((app) => [app.id, app]));
  const manual = rows
    .map((row) => ({
      id: row.id,
      position:
        config.field === "hotPosition"
          ? row.hotPosition
          : config.field === "editorPosition"
            ? row.editorPosition
            : row.recommendPosition,
    }))
    .filter((row): row is { id: string; position: number } => row.position !== null)
    .sort((a, b) => a.position - b.position)
    .map((row) => byId.get(row.id))
    .filter((app): app is AppCardDto => Boolean(app));

  const picked = [...manual];
  for (const app of apps) {
    if (picked.length >= config.count) break;
    if (!picked.some((item) => item.id === app.id)) picked.push(app);
  }
  return picked.slice(0, config.count);
}

/**
 * 查询 APP 首页推荐位，保留给旧接口使用（等同精品推荐）。
 * @returns 固定长度的推荐位数组
 */
export async function getRecommendationSlots(): Promise<RecommendationSlot[]> {
  return getRankingSlots("FEATURED");
}

/**
 * 保存 APP 首页推荐位，保留给旧接口使用（等同精品推荐）。
 * @param appIds 长度为 6 的应用 ID 数组，元素可为 null
 * @returns 保存后的推荐位
 */
export async function setRecommendationSlots(
  appIds: Array<string | null>,
): Promise<RecommendationSlot[]> {
  return setRankingSlots("FEATURED", appIds);
}
