import { prisma } from "../db";
import { MAX_PER_CATEGORY, TIDE_WEIGHTS } from "@/lib/recommendation-weights";
import {
  getRankingConfig,
  getRankingSlots,
  setRankingSlots,
  type RankingList,
  type RecommendationSlot,
} from "./recommendation.service";

/**
 * 潮汐指数（TideScore）：平台自研的榜单推荐评分。
 *
 * 与单纯按下载量排序不同，潮汐指数同时衡量长期口碑、近期热度、增长动能、
 * 内容新鲜度、运营置顶与下载转化六个维度，并在最终排榜时做品类多样性约束，
 * 避免同一分类霸榜。分数全部由站内真实数据计算，不依赖外部服务。
 * 权重定义在 @/lib/recommendation-weights，后台展示与计算共用同一份。
 */

/** 单次智能排榜最多展示的候选数 */
const PREVIEW_LIMIT = 12;

/** 新鲜度衰减周期（天） */
const FRESHNESS_DAYS = 180;

/** 评分维度明细，均为 0-1 的归一化值 */
export interface TideBreakdown {
  popularity: number;
  heat: number;
  momentum: number;
  freshness: number;
  pinned: number;
  conversion: number;
}

/** 智能推荐候选应用 */
export interface SmartCandidate {
  id: string;
  slug: string;
  name: string;
  category: string;
  pinned: boolean;
  downloadCount: number;
  /** 近 30 天安装数 */
  installs30: number;
  /** 近 30 天下载数 */
  downloads30: number;
  /** 近 30 天浏览次数 */
  pv30: number;
  /** 发布天数 */
  ageDays: number;
  /** 潮汐指数，满分 100 */
  score: number;
  /** 各维度归一化明细 */
  breakdown: TideBreakdown;
}

/** 智能排榜结果 */
export interface SmartRankingResult {
  list: RankingList;
  mode: "fill" | "replace";
  /** 与榜单位数等长的应用 ID 数组，null 表示无人可选 */
  appIds: Array<string | null>;
  /** 本次进入榜单的应用及分数 */
  picks: SmartCandidate[];
}

/** 单应用事件聚合 */
interface EventStat {
  installs: number;
  downloads: number;
  pv: number;
  total: number;
}

/**
 * 聚合近 N 天的事件量。
 * @param since 起始时间
 * @returns 按应用 ID 索引的统计
 */
async function aggregateEvents(since: Date): Promise<Map<string, EventStat>> {
  const rows = await prisma.analyticsEvent.groupBy({
    by: ["appId", "type"],
    where: { appId: { not: null }, createdAt: { gte: since } },
    _count: { _all: true },
  });

  const result = new Map<string, EventStat>();
  for (const row of rows) {
    if (!row.appId) continue;
    const stat = result.get(row.appId) ?? { installs: 0, downloads: 0, pv: 0, total: 0 };
    const count = row._count._all;
    if (row.type === "install") stat.installs += count;
    else if (row.type === "download") stat.downloads += count;
    else if (row.type === "page_view") stat.pv += count;
    stat.total += count;
    result.set(row.appId, stat);
  }
  return result;
}

/**
 * 计算全部公开应用的潮汐指数。
 * @returns 按分数从高到低排序的候选，分数相同按下载量与发布时间兜底
 */
export async function computeTideCandidates(): Promise<SmartCandidate[]> {
  const now = Date.now();
  const since30 = new Date(now - 30 * 86_400_000);
  const since7 = new Date(now - 7 * 86_400_000);

  const [apps, stat30, stat7] = await Promise.all([
    prisma.app.findMany({
      where: { visibility: "PUBLIC" },
      select: {
        id: true,
        slug: true,
        name: true,
        category: true,
        pinned: true,
        downloadCount: true,
        createdAt: true,
      },
    }),
    aggregateEvents(since30),
    aggregateEvents(since7),
  ]);

  const maxDownloads = Math.max(1, ...apps.map((app) => app.downloadCount));
  const maxTotal30 = Math.max(
    1,
    ...apps.map((app) => stat30.get(app.id)?.total ?? 0),
  );

  return apps
    .map((app) => {
      const s30 = stat30.get(app.id) ?? { installs: 0, downloads: 0, pv: 0, total: 0 };
      const s7 = stat7.get(app.id) ?? { installs: 0, downloads: 0, pv: 0, total: 0 };
      const ageDays = Math.max(0, (now - app.createdAt.getTime()) / 86_400_000);

      const popularity = Math.log1p(app.downloadCount) / Math.log1p(maxDownloads);
      const heat = s30.total / maxTotal30;
      // 近 7 天日均 / 近 30 天日均；1 表示热度持平，上限 1.5
      const daily30 = s30.total / 30;
      const growth = daily30 > 0 ? s7.total / 7 / daily30 : s7.total > 0 ? 1.5 : 0;
      const momentum = Math.min(1.5, growth) / 1.5;
      const freshness = Math.max(0, 1 - ageDays / FRESHNESS_DAYS);
      const pinned = app.pinned ? 1 : 0;
      const conversion = s30.downloads > 0 ? Math.min(1, s30.installs / s30.downloads) : 0;

      const breakdown: TideBreakdown = {
        popularity,
        heat,
        momentum,
        freshness,
        pinned,
        conversion,
      };
      const score =
        popularity * TIDE_WEIGHTS.popularity +
        heat * TIDE_WEIGHTS.heat +
        momentum * TIDE_WEIGHTS.momentum +
        freshness * TIDE_WEIGHTS.freshness +
        pinned * TIDE_WEIGHTS.pinned +
        conversion * TIDE_WEIGHTS.conversion;

      return {
        id: app.id,
        slug: app.slug,
        name: app.name,
        category: app.category,
        pinned: app.pinned,
        downloadCount: app.downloadCount,
        installs30: s30.installs,
        downloads30: s30.downloads,
        pv30: s30.pv,
        ageDays: Math.round(ageDays),
        score: Math.round(score * 10) / 10,
        breakdown,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.downloadCount - a.downloadCount ||
        a.name.localeCompare(b.name, "zh-CN"),
    );
}

/**
 * 查询潮汐指数候选榜，供运营预览。
 * @param limit 返回条数，默认 12
 * @returns 分数从高到低的候选
 */
export async function listTideCandidates(limit = PREVIEW_LIMIT): Promise<SmartCandidate[]> {
  const all = await computeTideCandidates();
  return all.slice(0, Math.max(1, limit));
}

/**
 * 在品类多样性约束下依次取候选；不足时自动放宽限制。
 * @param ordered 已排序候选
 * @param count 需要取出的数量
 * @param used 已占用的应用 ID
 * @param categories 已占用的分类计数
 * @returns 选中的应用
 */
function pickDiverse(
  ordered: SmartCandidate[],
  count: number,
  used: Set<string>,
  categories: Map<string, number>,
): SmartCandidate[] {
  const picked: SmartCandidate[] = [];

  const tryPick = (enforceDiversity: boolean): void => {
    for (const candidate of ordered) {
      if (picked.length >= count) return;
      if (used.has(candidate.id)) continue;
      if (enforceDiversity && (categories.get(candidate.category) ?? 0) >= MAX_PER_CATEGORY) {
        continue;
      }
      picked.push(candidate);
      used.add(candidate.id);
      categories.set(candidate.category, (categories.get(candidate.category) ?? 0) + 1);
    }
  };

  tryPick(true);
  if (picked.length < count) tryPick(false);
  return picked;
}

/**
 * 生成智能排榜结果。
 * - fill：保留已有手动槽位，只用算法补齐空位
 * - replace：完全按潮汐指数重排
 * @param list 榜单键
 * @param mode 补位或重排
 * @returns 排榜结果
 */
export async function buildSmartRanking(
  list: RankingList,
  mode: "fill" | "replace",
): Promise<SmartRankingResult> {
  const config = getRankingConfig(list);
  const [candidates, current] = await Promise.all([
    computeTideCandidates(),
    mode === "fill" ? getRankingSlots(config.key) : Promise.resolve([] as RecommendationSlot[]),
  ]);

  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const appIds: Array<string | null> = current.map((slot) => slot.app?.id ?? null);
  const used = new Set<string>(appIds.filter((id): id is string => Boolean(id)));
  const categories = new Map<string, number>();
  for (const id of used) {
    const candidate = byId.get(id);
    if (candidate) {
      categories.set(candidate.category, (categories.get(candidate.category) ?? 0) + 1);
    }
  }

  const emptyPositions: number[] = [];
  for (let index = 0; index < config.count; index += 1) {
    if (!appIds[index]) emptyPositions.push(index);
  }

  const picked = pickDiverse(candidates, emptyPositions.length, used, categories);
  emptyPositions.forEach((position, index) => {
    appIds[position] = picked[index]?.id ?? null;
  });

  return {
    list: config.key,
    mode,
    appIds,
    picks: appIds
      .map((id) => (id ? byId.get(id) : undefined))
      .filter((candidate): candidate is SmartCandidate => Boolean(candidate)),
  };
}

/**
 * 计算并立即应用智能排榜，写入方式与手动保存一致（不改变应用更新时间）。
 * @param list 榜单键
 * @param mode 补位或重排
 * @returns 保存后的槽位与本次选中的应用
 */
export async function applySmartRanking(
  list: RankingList,
  mode: "fill" | "replace",
): Promise<{ slots: RecommendationSlot[]; result: SmartRankingResult }> {
  const result = await buildSmartRanking(list, mode);
  const slots = await setRankingSlots(result.list, result.appIds);
  return { slots, result };
}
