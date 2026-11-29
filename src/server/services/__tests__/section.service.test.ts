import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApp, deleteApp } from "../app.service";
import {
  createSection,
  deleteSection,
  listSections,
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
    expect(sections.find((section) => section.key === "WEB")?.mode).toBe("WEB");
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
});
