import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { getRankingSlots, setRankingSlots } from "../recommendation.service";
import {
  buildSmartRanking,
  listTideCandidates,
} from "../smart-recommendation.service";

/**
 * 创建智能推荐测试应用。
 * @param slug 应用标识
 * @param name 应用名称
 * @param category 分类
 * @param downloadCount 累计下载量
 * @param options 额外字段
 * @returns 应用记录
 */
async function createTestApp(
  slug: string,
  name: string,
  category = "工具",
  downloadCount = 0,
  options: { visibility?: "PUBLIC" | "PRIVATE"; pinned?: boolean; ageDays?: number } = {},
) {
  const createdAt = new Date(Date.now() - (options.ageDays ?? 0) * 86_400_000);
  return prisma.app.create({
    data: {
      slug,
      name,
      summary: "智能推荐测试",
      type: "ANDROID",
      category,
      visibility: options.visibility ?? "PUBLIC",
      pinned: options.pinned ?? false,
      downloadCount,
      createdAt,
    },
  });
}

/**
 * 写入指定天前的统计事件。
 * @param appId 应用 ID
 * @param type 事件类型
 * @param count 数量
 * @param daysAgo 距今天数
 * @returns 无
 */
async function seedEvents(
  appId: string,
  type: string,
  count: number,
  daysAgo: number,
): Promise<void> {
  const createdAt = new Date(Date.now() - daysAgo * 86_400_000);
  await prisma.analyticsEvent.createMany({
    data: Array.from({ length: count }, () => ({ type, appId, createdAt })),
  });
}

describe("潮汐指数智能推荐", () => {
  beforeEach(async () => {
    await prisma.analyticsEvent.deleteMany();
    await prisma.app.deleteMany();
  });

  it("综合口碑、近热与转化计算分数并排序", async () => {
    await createTestApp("tide-a", "老牌应用", "工具", 1000);
    await createTestApp("tide-b", "新晋热门", "工具", 0);
    const steady = await createTestApp("tide-c", "稳定应用", "工具", 600, { ageDays: 30 });

    const hot = await prisma.app.findUniqueOrThrow({ where: { slug: "tide-b" } });
    await seedEvents(hot.id, "page_view", 150, 1);
    await seedEvents(hot.id, "page_view", 50, 3);
    await seedEvents(steady.id, "download", 80, 5);
    await seedEvents(steady.id, "install", 60, 5);
    await seedEvents(steady.id, "page_view", 20, 5);
    await seedEvents(steady.id, "download", 20, 40);

    const ranked = await listTideCandidates(10);
    const ids = ranked.map((item) => item.id);
    expect(ids[0]).toBe(steady.id);
    expect(ids.indexOf(hot.id)).toBeLessThan(ids.indexOf((await prisma.app.findUniqueOrThrow({ where: { slug: "tide-a" } })).id));

    const steadyCandidate = ranked.find((item) => item.id === steady.id);
    expect(steadyCandidate?.score).toBeGreaterThan(0);
    expect(steadyCandidate?.downloads30).toBe(80);
    expect(steadyCandidate?.installs30).toBe(60);
    expect(steadyCandidate?.breakdown.conversion ?? 0).toBeGreaterThan(0);
  });

  it("私有应用不进入候选，置顶获得额外加分", async () => {
    const normal = await createTestApp("tide-normal", "普通应用");
    const pinned = await createTestApp("tide-pinned", "置顶应用", "工具", 0, { pinned: true });
    const privateApp = await createTestApp("tide-private", "私有应用", "工具", 0, {
      visibility: "PRIVATE",
    });

    const ranked = await listTideCandidates(10);
    expect(ranked.map((item) => item.id)).not.toContain(privateApp.id);
    expect(ranked.some((item) => item.id === pinned.id)).toBe(true);
    expect(ranked.find((item) => item.id === pinned.id)?.score ?? 0).toBeGreaterThan(
      ranked.find((item) => item.id === normal.id)?.score ?? 0,
    );
  });

  it("补位保留人工槽位，重排完全按算法生成", async () => {
    const manual = await createTestApp("tide-manual", "人工选择", "工具", 0, { ageDays: 90 });
    for (let index = 0; index < 8; index += 1) {
      await createTestApp(`tide-fill-${index}`, `算法候选 ${index}`, "工具", 500 - index * 10);
    }

    await setRankingSlots("FEATURED", [manual.id, null, null, null, null, null]);
    const filled = await buildSmartRanking("FEATURED", "fill");
    expect(filled.appIds[0]).toBe(manual.id);
    expect(filled.appIds).toHaveLength(6);
    expect(new Set(filled.appIds.filter(Boolean)).size).toBe(6);

    const replaced = await buildSmartRanking("FEATURED", "replace");
    expect(replaced.appIds).toHaveLength(6);
    expect(replaced.appIds[0]).not.toBe(manual.id);
    expect(new Set(replaced.appIds.filter(Boolean)).size).toBe(6);

    // 保存后槽位与人工干预字段同步
    await setRankingSlots("FEATURED", filled.appIds);
    const slots = await getRankingSlots("FEATURED");
    expect(slots[0]?.app?.id).toBe(manual.id);
  });

  it("同一分类在候选充足时最多占两席", async () => {
    for (let index = 0; index < 6; index += 1) {
      await createTestApp(`tide-tool-${index}`, `工具 ${index}`, "工具", 1000 - index * 10);
    }
    await createTestApp("tide-game-0", "游戏 0", "游戏", 200);
    await createTestApp("tide-game-1", "游戏 1", "游戏", 190);
    await createTestApp("tide-media-0", "影音 0", "影音", 100);
    await createTestApp("tide-media-1", "影音 1", "影音", 90);

    const result = await buildSmartRanking("FEATURED", "replace");
    const counts = new Map<string, number>();
    for (const pick of result.picks) {
      counts.set(pick.category, (counts.get(pick.category) ?? 0) + 1);
    }
    expect(result.picks).toHaveLength(6);
    expect(counts.get("工具")).toBe(2);
    expect(counts.get("游戏")).toBe(2);
    expect(counts.get("影音")).toBe(2);
  });
});
