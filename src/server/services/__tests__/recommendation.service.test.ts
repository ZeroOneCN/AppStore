import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp } from "../app.service";
import {
  getRankingApps,
  getRankingSlots,
  getRecommendationSlots,
  listRecommendationOptions,
  setRankingSlots,
  setRecommendationSlots,
} from "../recommendation.service";

/**
 * 创建推荐位测试应用。
 * @param slug 应用标识
 * @param name 应用名称
 * @returns 应用记录
 */
async function createTestApp(slug: string, name: string) {
  return createApp({
    slug,
    name,
    summary: "推荐位测试",
    type: "ANDROID",
    category: "工具",
    packageName: `com.demo.${slug}`,
  });
}

describe("APP 首页推荐位", () => {
  beforeEach(async () => {
    await prisma.app.deleteMany();
  });

  it("按位置保存并返回推荐位", async () => {
    const first = await createTestApp("rec-a", "应用 A");
    const second = await createTestApp("rec-b", "应用 B");

    await setRecommendationSlots([first.id, null, second.id, null, null, null]);
    const slots = await getRecommendationSlots();

    expect(slots).toHaveLength(6);
    expect(slots[0]?.app?.id).toBe(first.id);
    expect(slots[1]?.app).toBeNull();
    expect(slots[2]?.app?.id).toBe(second.id);
    expect(slots[3]?.app).toBeNull();

    const stored = await prisma.app.findMany({
      where: { recommendPosition: { not: null } },
      orderBy: { recommendPosition: "asc" },
      select: { id: true, recommendPosition: true },
    });
    expect(stored).toEqual([
      { id: first.id, recommendPosition: 1 },
      { id: second.id, recommendPosition: 3 },
    ]);
  });

  it("重新保存会清空未保留的旧位置", async () => {
    const first = await createTestApp("rec-c", "应用 C");
    const second = await createTestApp("rec-d", "应用 D");

    await setRecommendationSlots([first.id, second.id, null, null, null, null]);
    await setRecommendationSlots([null, null, null, second.id, null, null]);

    const slots = await getRecommendationSlots();
    expect(slots[0]?.app).toBeNull();
    expect(slots[1]?.app).toBeNull();
    expect(slots[2]?.app).toBeNull();
    expect(slots[3]?.app?.id).toBe(second.id);

    const firstRow = await prisma.app.findUnique({ where: { id: first.id } });
    expect(firstRow?.recommendPosition).toBeNull();
  });

  it("拒绝重复应用、数量不符与不存在的应用", async () => {
    const app = await createTestApp("rec-e", "应用 E");

    await expect(
      setRecommendationSlots([app.id, app.id, null, null, null, null]),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(setRecommendationSlots([app.id, null, null])).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      setRecommendationSlots(["not-exist", null, null, null, null, null]),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("拒绝把私有应用设为推荐位", async () => {
    const privateApp = await createApp({
      slug: "rec-private-slot",
      name: "私有应用",
      summary: "推荐位测试",
      type: "ANDROID",
      category: "工具",
      packageName: "com.demo.recprivateslot",
      visibility: "PRIVATE",
    });

    await expect(
      setRecommendationSlots([privateApp.id, null, null, null, null, null]),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("可选应用仅包含公开应用", async () => {
    const publicApp = await createTestApp("rec-public", "公开应用");
    await createApp({
      slug: "rec-private",
      name: "私有应用",
      summary: "推荐位测试",
      type: "ANDROID",
      category: "工具",
      packageName: "com.demo.recprivate",
      visibility: "PRIVATE",
    });

    const options = await listRecommendationOptions();
    expect(options.map((option) => option.id)).toEqual([publicApp.id]);
  });

  it("编辑精选固定 6 位，留空位按算法补齐", async () => {
    const apps = [];
    for (let index = 0; index < 8; index += 1) {
      apps.push(await createTestApp(`editor-${index}`, `精选 ${index}`));
    }

    const slots = await setRankingSlots("EDITOR", [apps[3].id, null, apps[0].id, null, null, null]);
    expect(slots).toHaveLength(6);
    expect(slots[0]?.app?.id).toBe(apps[3].id);
    expect(slots[2]?.app?.id).toBe(apps[0].id);

    const ranking = await getRankingApps("EDITOR");
    expect(ranking).toHaveLength(6);
    expect(ranking[0]?.id).toBe(apps[3].id);
    expect(ranking[1]?.id).toBe(apps[0].id);
    expect(new Set(ranking.map((app) => app.id)).size).toBe(6);
  });

  it("保存榜单不会改动应用更新时间，也不影响其他榜单", async () => {
    const first = await createTestApp("rank-a", "榜单 A");
    const second = await createTestApp("rank-b", "榜单 B");

    const before = await prisma.app.findUnique({ where: { id: first.id } });
    await new Promise((resolve) => setTimeout(resolve, 10));

    await setRankingSlots("FEATURED", [first.id, null, null, null, null, null]);
    await setRankingSlots("HOT", [second.id, null, null, null, null, null, null, null, null, null]);
    await setRankingSlots("EDITOR", [first.id, null, null, null, null, null]);

    const after = await prisma.app.findUnique({ where: { id: first.id } });
    expect(after?.updatedAt.toISOString()).toBe(before?.updatedAt.toISOString());
    expect(after?.recommendPosition).toBe(1);
    expect(after?.editorPosition).toBe(1);

    const hot = await getRankingSlots("HOT");
    expect(hot[0]?.app?.id).toBe(second.id);
    const hotRow = await prisma.app.findUnique({ where: { id: second.id } });
    expect(hotRow?.recommendPosition).toBeNull();
  });
});
