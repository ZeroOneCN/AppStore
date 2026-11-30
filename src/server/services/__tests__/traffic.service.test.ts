import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp } from "../app.service";
import { recordDownload } from "../analytics.service";
import { getTrafficStats } from "../traffic.service";

/**
 * 创建流量统计用测试应用。
 * @returns 应用记录
 */
async function createTrafficApp() {
  return createApp({
    slug: "traffic-app",
    name: "流量应用",
    summary: "用于流量统计测试",
    type: "ANDROID",
    category: "工具",
    packageName: "com.demo.traffic",
  });
}

describe("流量统计", () => {
  beforeEach(async () => {
    await prisma.analyticsEvent.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
  });

  it("汇总下载流量、安装更新次数与应用排行", async () => {
    const app = await createTrafficApp();
    const now = new Date();
    await prisma.analyticsEvent.createMany({
      data: [
        { type: "download", appId: app.id, releaseId: "rel-1", bytes: 1000, createdAt: now },
        { type: "download", appId: app.id, releaseId: "rel-2", bytes: 2000, createdAt: now },
        { type: "install", appId: app.id, installType: "install", createdAt: now },
        { type: "install", appId: app.id, installType: "update", createdAt: now },
      ],
    });

    const stats = await getTrafficStats(7);
    expect(stats.totalBytes).toBe(3000);
    expect(stats.downloadCount).toBe(2);
    expect(stats.installCount).toBe(1);
    expect(stats.updateCount).toBe(1);
    expect(stats.averageBytes).toBe(1500);
    expect(stats.todayBytes).toBe(3000);
    expect(stats.monthBytes).toBe(3000);
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily.reduce((sum, point) => sum + point.bytes, 0)).toBe(3000);
    expect(stats.apps[0]).toMatchObject({
      appId: app.id,
      name: "流量应用",
      bytes: 3000,
      downloads: 2,
      share: 1,
    });
  });

  it("下载事件记录实际传输字节数", async () => {
    const app = await createTrafficApp();
    await recordDownload({
      request: new Request("http://localhost/api/download/rel-1"),
      appId: app.id,
      releaseId: "rel-1",
      bytes: 512,
    });

    const event = await prisma.analyticsEvent.findFirst({
      where: { type: "download", appId: app.id },
    });
    expect(event?.bytes).toBe(512);
  });

  it("空数据返回零值结构", async () => {
    const stats = await getTrafficStats(30);
    expect(stats.totalBytes).toBe(0);
    expect(stats.downloadCount).toBe(0);
    expect(stats.apps).toEqual([]);
    expect(stats.daily).toHaveLength(30);
  });
});
