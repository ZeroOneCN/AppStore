import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp } from "../app.service";
import { recordDeviceApps } from "../device-version.service";

const PACKAGE_NAME = "com.demo.device.version";

/**
 * 创建测试用应用。
 * @returns 应用记录
 */
async function seedApp() {
  return createApp({
    slug: `device-${Math.random().toString(36).slice(2, 8)}`,
    name: "设备版本测试",
    summary: "测试应用",
    type: "ANDROID",
    category: "工具",
    packageName: PACKAGE_NAME,
  });
}

describe("设备版本快照", () => {
  beforeEach(async () => {
    await prisma.deviceAppState.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
  });

  it("同一 MAC 的旧随机 ID 记录会被合并成一条", async () => {
    const app = await seedApp();

    await recordDeviceApps({
      deviceId: "legacy-random-id-123",
      deviceMac: "A4:2B:8C:4E:7A:1B",
      deviceModel: "Xiaomi M2012K11AC",
      osVersion: "Android 15",
      apps: [{ packageName: PACKAGE_NAME, versionCode: 1 }],
    });
    await recordDeviceApps({
      deviceId: "another-random-id-456",
      deviceMac: "a4-2b-8c-4e-7a-1b",
      deviceModel: "Xiaomi M2012K11AC",
      osVersion: "Android 15",
      apps: [{ packageName: PACKAGE_NAME, versionCode: 2 }],
    });

    const rows = await prisma.deviceAppState.findMany({ where: { appId: app.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].deviceId).toBe("mac:a42b8c4e7a1b");
    expect(rows[0].deviceMac).toBe("a4:2b:8c:4e:7a:1b");
    expect(rows[0].versionCode).toBe(2);
  });

  it("没有 MAC 时按客户端 ID 保持原有唯一约束", async () => {
    const app = await seedApp();

    await recordDeviceApps({
      deviceId: "random-device-id-789",
      apps: [{ packageName: PACKAGE_NAME, versionCode: 3 }],
    });
    await recordDeviceApps({
      deviceId: "random-device-id-789",
      apps: [{ packageName: PACKAGE_NAME, versionCode: 4 }],
    });

    const rows = await prisma.deviceAppState.findMany({ where: { appId: app.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].deviceId).toBe("random-device-id-789");
    expect(rows[0].versionCode).toBe(4);
  });
});
