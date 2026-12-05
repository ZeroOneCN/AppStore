import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp } from "../app.service";
import { getAnalyticsOverview, recordInstall, recordPageView } from "../analytics.service";
import { createDraft } from "../release.service";

const PACKAGE_NAME = "com.demo.analytics";

/**
 * 构造带 IP 与 UA 的测试请求。
 * @param path 请求路径
 * @param ip 客户端 IP
 * @returns Request
 */
function makeRequest(path: string, ip = "203.0.113.10"): Request {
  return new Request(`http://localhost:3000${path}`, {
    headers: { "user-agent": "Mozilla/5.0 AnalyticsTest", "x-real-ip": ip },
  });
}

/**
 * 创建测试用应用。
 * @param developerId 归属开发者
 * @returns 应用记录
 */
async function seedApp(developerId?: string) {
  return createApp({
    slug: `analytics-${Math.random().toString(36).slice(2, 8)}`,
    name: "统计测试",
    summary: "测试应用",
    type: "ANDROID",
    category: "工具",
    packageName: PACKAGE_NAME,
    developerId,
  });
}

describe("分析服务", () => {
  beforeEach(async () => {
    await prisma.analyticsEvent.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
    await prisma.developer.deleteMany();
  });

  it("记录页面浏览并聚合 PV、渠道与应用排行", async () => {
    const app = await seedApp();

    await recordPageView({
      request: makeRequest("/apps?from=wechat", "203.0.113.11"),
      path: "/apps",
      appId: app.id,
      channel: "wechat",
    });
    // 同一访客短时间内重复上报应被去重
    await recordPageView({
      request: makeRequest("/apps?from=wechat", "203.0.113.11"),
      path: "/apps",
      appId: app.id,
      channel: "wechat",
    });

    const overview = await getAnalyticsOverview({ days: 7 });
    expect(overview.totals.pv).toBe(1);
    expect(overview.totals.uv).toBe(1);
    expect(overview.channels[0]?.name).toBe("wechat");
    expect(overview.topApps[0]?.id).toBe(app.id);
  });

  it("记录安装上报并区分首次安装与更新", async () => {
    const app = await seedApp();
    await createDraft({
      appId: app.id,
      packageName: PACKAGE_NAME,
      versionCode: 3,
      versionName: "1.0.3",
      minSdk: 24,
      signFingerprint: null,
      filePath: `apks/${app.id}/3.apk`,
      fileSize: 1024,
      sha256: "sha-3",
    });

    const matched = await recordInstall({
      request: makeRequest("/install-report", "203.0.113.12"),
      packageName: PACKAGE_NAME,
      versionCode: 3,
      installType: "update",
      deviceModel: "Pixel 8",
      osVersion: "Android 15",
    });
    expect(matched).toBe(true);

    const overview = await getAnalyticsOverview({ days: 7 });
    expect(overview.totals.installs).toBe(1);
    expect(overview.totals.updates).toBe(1);
    expect(overview.totals.newInstalls).toBe(0);
    expect(overview.devices[0]?.name).toBe("Google Pixel 8");
    expect(overview.systems[0]?.name).toBe("Android 15");
  });

  it("同一 MAC 的多条安装事件只算一台设备", async () => {
    await seedApp();

    // 同一台设备先装 v3 再更新到 v4，MAC 大小写与型号空格不同，都应归并到同一设备
    await recordInstall({
      request: makeRequest("/install-report", "203.0.113.14"),
      packageName: PACKAGE_NAME,
      versionCode: 3,
      installType: "install",
      deviceModel: "  Xiaomi   M2012K11AC ",
      osVersion: "Android 15",
      deviceId: "a42b8c4e7a1b5c60",
      deviceMac: "A4:2B:8C:4E:7A:1B",
    });
    await recordInstall({
      request: makeRequest("/install-report", "203.0.113.14"),
      packageName: PACKAGE_NAME,
      versionCode: 4,
      installType: "update",
      deviceModel: "Xiaomi M2012K11AC",
      osVersion: "Android 15",
      deviceId: "a42b8c4e7a1b5c60",
      deviceMac: "a4-2b-8c-4e-7a-1b",
    });

    const overview = await getAnalyticsOverview({ days: 7 });
    expect(overview.totals.installs).toBe(2);
    expect(overview.totals.uniqueDevices).toBe(1);
    expect(overview.devices).toHaveLength(1);
    expect(overview.devices[0]).toMatchObject({ name: "Redmi K40", count: 1 });
    expect(overview.devices[0]?.hint).toContain("MAC a4:2b:**:**:7a:1b");
    expect(overview.deviceList).toHaveLength(1);
    expect(overview.deviceList[0]).toMatchObject({
      identity: "a4:2b:**:**:7a:1b",
      deviceModel: "Redmi K40",
      installs: 2,
    });
  });

  it("历史随机 ID 在型号与 IP 一致时归并到 ANDROID_ID", async () => {
    await seedApp();

    // 早期客户端没有 ANDROID_ID，卸载重装会生成新的随机串；型号与出口 IP 不变，
    // 系统版本可能已经从 Android 16 升到 17，仍应视为同一台设备
    await recordInstall({
      request: makeRequest("/install-report", "203.0.113.20"),
      packageName: PACKAGE_NAME,
      versionCode: 1,
      installType: "install",
      deviceModel: "23127PN0CC",
      osVersion: "Android 16",
      deviceId: "0f1e2d3c4b5a6978",
    });
    await recordInstall({
      request: makeRequest("/install-report", "203.0.113.20"),
      packageName: PACKAGE_NAME,
      versionCode: 1,
      installType: "install",
      deviceModel: "23127PN0CC",
      osVersion: "Android 17",
      deviceId: "aid:abc12345def",
    });
    // 另一个网络下的不同设备不能被并入
    await recordInstall({
      request: makeRequest("/install-report", "203.0.113.21"),
      packageName: PACKAGE_NAME,
      versionCode: 1,
      installType: "install",
      deviceModel: "23127PN0CC",
      osVersion: "Android 17",
      deviceId: "99aa88bb77cc66dd",
    });

    const overview = await getAnalyticsOverview({ days: 7 });
    expect(overview.totals.uniqueDevices).toBe(2);
    expect(overview.deviceList).toHaveLength(2);
    expect(overview.deviceList.map((item) => item.identity)).toContain("ANDROID abc12345");
    expect(overview.devices).toHaveLength(1);
    expect(overview.devices[0]).toMatchObject({ name: "Xiaomi 14", count: 2 });
  });

  it("同一指纹下存在多个稳定标识时不合并随机 ID", async () => {
    await seedApp();

    for (const deviceId of ["aid:aaa11111", "aid:bbb22222", "ccdd33445566"]) {
      await recordInstall({
        request: makeRequest("/install-report", "203.0.113.30"),
        packageName: PACKAGE_NAME,
        versionCode: 1,
        installType: "install",
        deviceModel: "23127PN0CC",
        osVersion: "Android 17",
        deviceId,
      });
    }

    const overview = await getAnalyticsOverview({ days: 7 });
    // 两台同型号设备共用出口 IP 时无法判断随机串归属，保持三条，避免误合并
    expect(overview.totals.uniqueDevices).toBe(3);
  });

  it("未知包名的安装上报不会写入", async () => {
    const matched = await recordInstall({
      request: makeRequest("/install-report", "203.0.113.13"),
      packageName: "com.unknown.app",
      versionCode: 1,
      installType: "install",
    });
    expect(matched).toBe(false);
    expect(await prisma.analyticsEvent.count()).toBe(0);
  });

  it("开发者统计只包含自己名下的应用", async () => {
    const developerA = await prisma.developer.create({
      data: { username: "dev-a", passwordHash: "x", displayName: "开发者 A" },
    });
    const developerB = await prisma.developer.create({
      data: { username: "dev-b", passwordHash: "x", displayName: "开发者 B" },
    });
    const appA = await seedApp(developerA.id);
    const appB = await prisma.app.create({
      data: {
        slug: "analytics-b",
        name: "B 应用",
        summary: "测试",
        type: "ANDROID",
        category: "工具",
        developerId: developerB.id,
      },
    });

    await prisma.analyticsEvent.createMany({
      data: [
        { type: "page_view", appId: appA.id, path: "/a", visitorId: "v1" },
        { type: "page_view", appId: appB.id, path: "/b", visitorId: "v2" },
      ],
    });

    const overview = await getAnalyticsOverview({ days: 7, developerId: developerA.id });
    expect(overview.totals.pv).toBe(1);
    expect(overview.topApps.map((app) => app.id)).toEqual([appA.id]);
  });

  it("开发者统计覆盖协作应用，并可区分归属与协作口径", async () => {
    const owner = await prisma.developer.create({
      data: { username: "dev-owner", passwordHash: "x", displayName: "归属者" },
    });
    const collaborator = await prisma.developer.create({
      data: { username: "dev-collab", passwordHash: "x", displayName: "协作者" },
    });
    const ownApp = await seedApp(collaborator.id);
    const sharedApp = await prisma.app.create({
      data: {
        slug: "analytics-shared",
        name: "协作应用",
        summary: "测试",
        type: "ANDROID",
        category: "工具",
        developerId: owner.id,
      },
    });
    await prisma.appCollaborator.create({
      data: { appId: sharedApp.id, developerId: collaborator.id, role: "VIEWER" },
    });
    await prisma.analyticsEvent.createMany({
      data: [
        { type: "page_view", appId: ownApp.id, path: "/own", visitorId: "v-own" },
        { type: "page_view", appId: sharedApp.id, path: "/shared", visitorId: "v-shared" },
      ],
    });

    const all = await getAnalyticsOverview({ days: 7, developerId: collaborator.id });
    expect(all.totals.pv).toBe(2);
    expect(all.appScope).toEqual({ owned: 1, collaborator: 1, applied: "all" });

    const owned = await getAnalyticsOverview({
      days: 7,
      developerId: collaborator.id,
      scope: "owned",
    });
    expect(owned.totals.pv).toBe(1);
    expect(owned.topApps.map((app) => app.id)).toEqual([ownApp.id]);

    const shared = await getAnalyticsOverview({
      days: 7,
      developerId: collaborator.id,
      scope: "collaborator",
    });
    expect(shared.totals.pv).toBe(1);
    expect(shared.topApps.map((app) => app.id)).toEqual([sharedApp.id]);
  });

  it("自定义起止日期只统计区间内事件", async () => {
    const app = await seedApp();
    await prisma.analyticsEvent.createMany({
      data: [
        {
          type: "page_view",
          appId: app.id,
          path: "/inside",
          visitorId: "in",
          createdAt: new Date("2026-11-10T10:00:00"),
        },
        {
          type: "page_view",
          appId: app.id,
          path: "/outside",
          visitorId: "out",
          createdAt: new Date("2026-10-01T10:00:00"),
        },
      ],
    });

    const overview = await getAnalyticsOverview({
      start: "2026-11-01",
      end: "2026-11-20",
    });
    expect(overview.totals.pv).toBe(1);
    expect(overview.range.start).toBe("2026-11-01");
    expect(overview.range.end).toBe("2026-11-20");
  });

  it("一年范围按月汇总", async () => {
    const app = await seedApp();
    await prisma.analyticsEvent.create({
      data: { type: "download", appId: app.id, path: "/download", visitorId: "v9" },
    });

    // 统计范围按本地日期解析，这里同样使用本地日期，避免 UTC 与本地跨天导致用例偶发失败
    const formatLocalDate = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 364);
    const startText = formatLocalDate(start);
    const endText = formatLocalDate(end);

    const overview = await getAnalyticsOverview({ start: startText, end: endText });
    expect(overview.granularity).toBe("month");
    expect(overview.series.length).toBeGreaterThanOrEqual(12);
    expect(overview.totals.downloads).toBe(1);
  });
});
