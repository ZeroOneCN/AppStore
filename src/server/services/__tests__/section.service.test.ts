import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp, deleteApp } from "../app.service";
import {
  createSection,
  deleteSection,
  listSections,
  reorderSections,
  updateSection,
} from "../section.service";

describe("分区服务", () => {
  beforeEach(async () => {
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
  });

  it("首次访问自动初始化 Android 与网页作品", async () => {
    const sections = await listSections();
    expect(sections.map((section) => section.key)).toEqual(
      expect.arrayContaining(["ANDROID", "WEB"]),
    );
    expect(sections.find((section) => section.key === "ANDROID")?.mode).toBe("RELEASE");
    expect(sections.find((section) => section.key === "ANDROID")?.artifact).toBe("APK");
    expect(sections.find((section) => section.key === "WEB")?.mode).toBe("WEB");
    expect(sections.find((section) => section.key === "WEB")?.artifact).toBe("NONE");
  });

  it("新建分区并拒绝重复与非法标识", async () => {
    const created = await createSection({ key: "IOS", name: "iOS 应用", mode: "RELEASE" });
    expect(created.key).toBe("IOS");
    expect(created.appCount).toBe(0);

    await expect(createSection({ key: "ios", name: "重复", mode: "RELEASE" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(createSection({ key: "bad key", name: "非法", mode: "WEB" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await deleteSection(created.id);
  });

  it("停用分区后不能用于新建应用", async () => {
    const section = await createSection({ key: "TV", name: "电视应用", mode: "RELEASE" });
    await updateSection(section.id, { enabled: false });

    await expect(
      createApp({
        name: "电视应用",
        summary: "测试分区停用",
        slug: "tv-app",
        type: "TV",
        category: "工具",
        packageName: "com.demo.tv",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await deleteSection(section.id);
  });

  it("分区下存在应用时禁止删除", async () => {
    const section = await createSection({ key: "PAD", name: "平板应用", mode: "RELEASE" });
    const app = await createApp({
      name: "平板应用",
      summary: "测试删除保护",
      slug: "pad-app",
      type: "PAD",
      category: "工具",
      packageName: "com.demo.pad",
    });

    await expect(deleteSection(section.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await deleteApp(app.id);
    await deleteSection(section.id);
  });

  it("分区下存在应用时禁止修改分发方式与安装包类型", async () => {
    const section = await createSection({ key: "WIN", name: "Windows 应用", mode: "RELEASE" });
    const app = await createApp({
      name: "桌面应用",
      summary: "测试模式变更保护",
      slug: "win-app",
      type: "WIN",
      category: "工具",
      packageName: "com.demo.win",
    });

    await expect(updateSection(section.id, { mode: "WEB" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(updateSection(section.id, { artifact: "IPA" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const renamed = await updateSection(section.id, { name: "Windows 桌面" });
    expect(renamed.name).toBe("Windows 桌面");

    await deleteApp(app.id);
    await deleteSection(section.id);
  });

  it("预留安装包类型暂不支持创建应用", async () => {
    const section = await createSection({
      key: "IOS",
      name: "iOS 应用",
      mode: "RELEASE",
      artifact: "IPA",
    });
    expect(section.artifact).toBe("IPA");

    await expect(
      createApp({
        name: "iOS 应用",
        summary: "测试预留类型",
        slug: "ios-app",
        type: "IOS",
        category: "工具",
        packageName: "com.demo.ios",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await deleteSection(section.id);
  });

  it("按给定顺序原子重排分区", async () => {
    const before = await listSections();
    const reversed = [...before].reverse().map((section) => section.id);

    const after = await reorderSections(reversed);
    expect(after.map((section) => section.id)).toEqual(reversed);
    expect(after.map((section) => section.sortOrder)).toEqual(reversed.map((_, index) => index));

    // 恢复原顺序，避免影响其他用例
    await reorderSections(before.map((section) => section.id));
  });
});
