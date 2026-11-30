import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import {
  computeDeveloperMetrics,
  createAchievement,
  getAchievementUnlockDetail,
  grantAchievement,
  listAchievementsForAdmin,
  listAchievementsForDeveloper,
  markAchievementsSeen,
  revokeAchievement,
  syncAchievements,
  updateAchievement,
} from "../achievement.service";
import { createApp } from "../app.service";
import { updateAchievementEnabled } from "../settings.service";

/** 创建测试开发者 */
async function createDeveloper() {
  return prisma.developer.create({
    data: { username: "ach-dev", passwordHash: "x", displayName: "成就测试" },
  });
}

/**
 * 创建测试应用并可选覆盖下载量。
 * @param developerId 开发者 ID
 * @param downloadCount 下载量
 * @returns 应用记录
 */
async function createTestApp(developerId: string, downloadCount = 0) {
  const app = await createApp({
    slug: "ach-app",
    name: "成就应用",
    summary: "用于成就测试",
    type: "ANDROID",
    category: "工具",
    packageName: "com.demo.achievement",
    developerId,
  });
  if (downloadCount > 0) {
    await prisma.app.update({ where: { id: app.id }, data: { downloadCount } });
  }
  return app;
}

describe("成就服务", () => {
  beforeEach(async () => {
    await prisma.developerAchievement.deleteMany();
    await prisma.achievement.deleteMany();
    await prisma.analyticsEvent.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
    await prisma.developer.deleteMany();
    await updateAchievementEnabled(true);
  });

  it("达到下载阈值自动解锁一次，标记通知后不再弹出", async () => {
    const developer = await createDeveloper();
    await createTestApp(developer.id, 120);
    await createAchievement({
      name: "下载达人",
      description: "累计下载达到 100",
      icon: "download",
      metric: "DOWNLOAD_TOTAL",
      threshold: 100,
    });

    const pending = await syncAchievements(developer.id);
    expect(pending.map((item) => item.name)).toEqual(["下载达人"]);

    // 重复访问不会重复解锁
    await syncAchievements(developer.id);
    expect(await prisma.developerAchievement.count({ where: { developerId: developer.id } })).toBe(1);

    await markAchievementsSeen(developer.id, pending.map((item) => item.id));
    expect(await syncAchievements(developer.id)).toEqual([]);

    const wall = await listAchievementsForDeveloper(developer.id);
    expect(wall.enabled).toBe(true);
    expect(wall.items[0]?.unlocked).toBe(true);
    expect(wall.items[0]?.progressValue).toBe(120);

    const adminItems = await listAchievementsForAdmin();
    expect(adminItems[0]?.unlockCount).toBe(1);
  });

  it("新建成就后自动补发已达标的开发者，无需开发者登录后台", async () => {
    const developer = await createDeveloper();
    await createTestApp(developer.id, 60);
    await createAchievement({
      name: "下载半百",
      description: "累计下载达到 50",
      icon: "download",
      metric: "DOWNLOAD_TOTAL",
      threshold: 50,
    });

    const rows = await prisma.developerAchievement.findMany({
      where: { developerId: developer.id },
      select: { source: true },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.source).toBe("SYSTEM");

    const wall = await listAchievementsForDeveloper(developer.id);
    expect(wall.items[0]?.unlocked).toBe(true);
  });

  it("总开关关闭时停止判定并隐藏成就墙", async () => {
    const developer = await createDeveloper();
    await createTestApp(developer.id, 50);
    await createAchievement({
      name: "应用达人",
      icon: "rocket",
      metric: "APP_COUNT",
      threshold: 1,
    });
    await updateAchievementEnabled(false);

    expect(await syncAchievements(developer.id)).toEqual([]);
    const wall = await listAchievementsForDeveloper(developer.id);
    expect(wall.enabled).toBe(false);
    expect(wall.items).toEqual([]);
  });

  it("安装量统计包含首次安装与更新", async () => {
    const developer = await createDeveloper();
    const app = await createTestApp(developer.id);
    await prisma.analyticsEvent.createMany({
      data: [
        { type: "install", appId: app.id, installType: "install" },
        { type: "install", appId: app.id, installType: "update" },
      ],
    });
    await createAchievement({
      name: "安装新星",
      icon: "install",
      metric: "INSTALL_TOTAL",
      threshold: 2,
    });

    const metrics = await computeDeveloperMetrics(developer.id);
    expect(metrics.INSTALL_TOTAL).toBe(2);
    expect(metrics.SINGLE_APP_INSTALL).toBe(2);
    expect((await syncAchievements(developer.id)).map((item) => item.name)).toEqual(["安装新星"]);
  });

  it("已发布应用与单应用下载阈值可解锁", async () => {
    const developer = await createDeveloper();
    const app = await createTestApp(developer.id, 30);
    await prisma.release.create({
      data: {
        appId: app.id,
        versionName: "1.0.0",
        versionCode: 1,
        filePath: "releases/test.apk",
        fileSize: 100,
        sha256: "a".repeat(64),
        status: "PUBLISHED",
        isCurrent: true,
        publishedAt: new Date(),
      },
    });
    await createAchievement({
      name: "正式上线",
      icon: "rocket",
      metric: "PUBLISHED_APP_COUNT",
      threshold: 1,
    });
    await createAchievement({
      name: "小有热度",
      icon: "flame",
      metric: "SINGLE_APP_DOWNLOAD",
      threshold: 30,
    });

    const pending = await syncAchievements(developer.id);
    expect(pending.map((item) => item.name).sort()).toEqual(["小有热度", "正式上线"]);
  });

  it("停用成就只隐藏展示，重新启用后已解锁记录仍在", async () => {
    const developer = await createDeveloper();
    await createTestApp(developer.id);
    const achievement = await createAchievement({
      name: "初次见面",
      icon: "star",
      metric: "APP_COUNT",
      threshold: 1,
    });
    await syncAchievements(developer.id);
    await updateAchievement(achievement.id, { enabled: false });

    expect((await listAchievementsForDeveloper(developer.id)).items).toEqual([]);
    expect(await syncAchievements(developer.id)).toEqual([]);

    await updateAchievement(achievement.id, { enabled: true });
    const wall = await listAchievementsForDeveloper(developer.id);
    expect(wall.items[0]?.unlocked).toBe(true);
  });

  it("手动发放与收回成就", async () => {
    const developer = await createDeveloper();
    await createTestApp(developer.id);
    const achievement = await createAchievement({
      name: "管理员认可",
      icon: "crown",
      metric: "DOWNLOAD_TOTAL",
      threshold: 9999,
    });

    await grantAchievement(achievement.id, developer.id);
    const pending = await syncAchievements(developer.id);
    expect(pending.map((item) => item.name)).toEqual(["管理员认可"]);

    const detail = await getAchievementUnlockDetail(achievement.id);
    expect(detail.unlockedCount).toBe(1);
    expect(detail.developers[0]?.manual).toBe(true);

    await expect(grantAchievement(achievement.id, developer.id)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await revokeAchievement(achievement.id, developer.id);
    expect(await syncAchievements(developer.id)).toEqual([]);
    await expect(revokeAchievement(achievement.id, developer.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("拒绝非法阈值与指标", async () => {
    await expect(
      createAchievement({
        name: "非法阈值",
        icon: "trophy",
        metric: "DOWNLOAD_TOTAL",
        threshold: 0,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await expect(
      createAchievement({
        name: "非法指标",
        icon: "trophy",
        metric: "UNKNOWN" as "DOWNLOAD_TOTAL",
        threshold: 1,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
