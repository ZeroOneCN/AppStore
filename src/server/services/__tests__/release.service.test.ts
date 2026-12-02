import type { App } from "@prisma/client";
import fs from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { resolveStoredPath } from "../../infra/paths";
import { createApp } from "../app.service";
import {
  archive,
  cleanupExpiredDrafts,
  createDraft,
  evaluateUpdate,
  listDownloadableReleases,
  overwriteRelease,
  pruneReleases,
  publish,
  setCurrent,
  updateReleaseMeta,
} from "../release.service";

const PACKAGE_NAME = "com.demo.notes";

/**
 * 创建测试用 Android 应用。
 * @returns 应用记录
 */
async function seedApp(): Promise<App> {
  return createApp({
    slug: "notes",
    name: "记事本",
    summary: "测试应用",
    type: "ANDROID",
    category: "工具",
    packageName: PACKAGE_NAME,
  });
}

/**
 * 创建版本草稿的简写。
 * @param app 所属应用
 * @param versionCode 版本号
 * @returns 版本记录
 */
async function draft(app: App, versionCode: number, extra: Partial<Parameters<typeof createDraft>[0]> = {}) {
  return createDraft({
    appId: app.id,
    packageName: PACKAGE_NAME,
    versionCode,
    versionName: `1.0.${versionCode}`,
    minSdk: 24,
    signFingerprint: "AA:BB",
    filePath: `apks/${app.id}/${versionCode}.apk`,
    fileSize: 2048,
    sha256: `sha-${versionCode}`,
    ...extra,
  });
}

describe("版本服务", () => {
  beforeEach(async () => {
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
  });

  it("包名不一致时拒绝创建草稿", async () => {
    const app = await seedApp();
    await expect(draft(app, 2, { packageName: "com.other" })).rejects.toMatchObject({
      code: "PACKAGE_MISMATCH",
    });
  });

  it("记录上传者并按可下载状态筛选历史版本", async () => {
    const app = await seedApp();
    const published = await draft(app, 2, { uploadedBy: "dev:alice" });
    await publish(published.id);
    const archived = await draft(app, 1, { uploadedBy: "admin" });
    await archive(archived.id);
    await draft(app, 3, { uploadedBy: "admin" });

    const stored = await prisma.release.findUniqueOrThrow({ where: { id: published.id } });
    expect(stored.uploadedBy).toBe("dev:alice");

    const downloadable = await listDownloadableReleases(app.id);
    expect(downloadable.map((item) => item.versionCode)).toEqual([2, 1]);
    expect(downloadable.map((item) => item.status)).toEqual(["PUBLISHED", "ARCHIVED"]);
  });

  it("重复版本号返回 VERSION_CONFLICT", async () => {
    const app = await seedApp();
    await draft(app, 2);
    await expect(draft(app, 2)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });

  it("一键清理只保留最新 10 个版本与当前版本", async () => {
    const app = await seedApp();
    const oldest = await draft(app, 1);
    await publish(oldest.id);
    for (let code = 2; code <= 12; code += 1) {
      await draft(app, code);
    }

    const result = await pruneReleases(app.id);

    // 12 个版本保留最新 10 个，当前版本 1 虽被挤出但继续保留，因此只删 1 个
    expect(result.removed).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.kept).toBe(11);
    const remaining = await prisma.release.findMany({ where: { appId: app.id } });
    expect(remaining).toHaveLength(11);
    expect(remaining.some((release) => release.versionCode === 1 && release.isCurrent)).toBe(true);
    expect(remaining.some((release) => release.versionCode === 2)).toBe(false);
  });

  it("一键清理在版本不足 10 个时不做任何删除", async () => {
    const app = await seedApp();
    for (let code = 1; code <= 10; code += 1) {
      await draft(app, code);
    }

    const result = await pruneReleases(app.id);
    expect(result.removed).toBe(0);
    expect(result.freedBytes).toBe(0);
    expect(await prisma.release.count({ where: { appId: app.id } })).toBe(10);
  });

  it("超过 24 小时未发布的草稿会被自动清理", async () => {
    const app = await seedApp();
    const stale = await draft(app, 1);
    const fresh = await draft(app, 2);
    const staleFile = resolveStoredPath(stale.filePath);
    await fs.mkdir(path.dirname(staleFile), { recursive: true });
    await fs.writeFile(staleFile, "stale-apk");
    await prisma.release.update({
      where: { id: stale.id },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });

    const removed = await cleanupExpiredDrafts();

    expect(removed).toBe(1);
    const remaining = await prisma.release.findMany({ where: { appId: app.id } });
    expect(remaining.map((release) => release.id)).toEqual([fresh.id]);
    // 服务器上的安装包文件必须被真实删除，而不是只删记录
    await expect(fs.stat(staleFile)).rejects.toThrow();
  });

  it("覆盖同版本号保留版本 ID、发布时间与下载统计，并更新包信息", async () => {
    const app = await seedApp();
    const original = await draft(app, 3, { uploadedBy: "admin", changelog: "旧日志" });
    await publish(original.id);
    await prisma.release.update({ where: { id: original.id }, data: { downloadCount: 12 } });
    const publishedAt = (
      await prisma.release.findUniqueOrThrow({ where: { id: original.id } })
    ).publishedAt;

    const updated = await overwriteRelease({
      releaseId: original.id,
      versionName: "1.0.4",
      filePath: `apks/${app.id}/3.apk`,
      fileSize: 4096,
      sha256: "sha-new",
      signFingerprint: "CC:DD",
      minSdk: 26,
      changelog: "",
      uploadedBy: "dev:alice",
      publish: true,
    });

    expect(updated.id).toBe(original.id);
    expect(updated.versionName).toBe("1.0.4");
    expect(updated.fileSize).toBe(4096);
    expect(updated.sha256).toBe("sha-new");
    expect(updated.status).toBe("PUBLISHED");
    expect(updated.isCurrent).toBe(true);
    expect(updated.downloadCount).toBe(12);
    expect(updated.uploadedBy).toBe("dev:alice");
    expect(updated.changelog).toBe("旧日志");
    expect(updated.publishedAt?.getTime()).toBe(publishedAt?.getTime());
  });

  it("已归档版本覆盖后不能直接发布", async () => {
    const app = await seedApp();
    const release = await draft(app, 4);
    await archive(release.id);

    await expect(
      overwriteRelease({
        releaseId: release.id,
        versionName: "1.0.4",
        filePath: `apks/${app.id}/4.apk`,
        fileSize: 1024,
        sha256: "sha-4b",
        signFingerprint: null,
        minSdk: null,
        publish: true,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const stored = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
    expect(stored.status).toBe("ARCHIVED");
    expect(stored.sha256).toBe("sha-4");
  });

  it("发布新版本会取消旧版本的当前标记", async () => {
    const app = await seedApp();
    const first = await draft(app, 1);
    const second = await draft(app, 2);

    await publish(first.id);
    await publish(second.id);

    const releases = await prisma.release.findMany({ where: { appId: app.id } });
    expect(releases.filter((item) => item.isCurrent)).toHaveLength(1);
    expect(releases.find((item) => item.isCurrent)?.versionCode).toBe(2);
    expect(releases.every((item) => item.status === "PUBLISHED")).toBe(true);
  });

  it("回滚当前版本不影响更新判定（仍取最大版本号）", async () => {
    const app = await seedApp();
    const first = await draft(app, 1);
    const second = await draft(app, 2);
    await publish(first.id);
    await publish(second.id);

    await setCurrent(first.id);
    const current = await prisma.release.findFirst({ where: { appId: app.id, isCurrent: true } });
    expect(current?.versionCode).toBe(1);

    const result = await evaluateUpdate(PACKAGE_NAME, 1);
    expect(result.hasUpdate).toBe(true);
    expect(result.latest?.versionCode).toBe(2);
  });

  it("当前版本等于最新版本时无更新", async () => {
    const app = await seedApp();
    const release = await draft(app, 5);
    await publish(release.id);

    const result = await evaluateUpdate(PACKAGE_NAME, 5);
    expect(result.hasUpdate).toBe(false);
    expect(result.latest).toBeNull();
  });

  it("私有应用仍可检查到更新（不进入前台列表）", async () => {
    const app = await seedApp();
    await prisma.app.update({ where: { id: app.id }, data: { visibility: "PRIVATE" } });
    const release = await draft(app, 6);
    await publish(release.id);

    const result = await evaluateUpdate(PACKAGE_NAME, 5);
    expect(result.hasUpdate).toBe(true);
    expect(result.latest?.versionCode).toBe(6);
    // 私有开发者应用同样返回版本 ID，用于查询增量补丁
    expect(result.latest?.id).toBe(release.id);
  });

  it("低于最低支持版本时强制更新", async () => {
    const app = await seedApp();
    const release = await draft(app, 10, { minSupportedVersionCode: 8 });
    await publish(release.id);

    const forced = await evaluateUpdate(PACKAGE_NAME, 7);
    expect(forced.hasUpdate).toBe(true);
    expect(forced.forceUpdate).toBe(true);
    expect(forced.latest?.minSupportedVersionCode).toBe(8);

    const optional = await evaluateUpdate(PACKAGE_NAME, 8);
    expect(optional.hasUpdate).toBe(true);
    expect(optional.forceUpdate).toBe(false);
  });

  it("强制更新标记优先于版本判断", async () => {
    const app = await seedApp();
    const release = await draft(app, 3, { forceUpdate: true });
    await publish(release.id);

    expect((await evaluateUpdate(PACKAGE_NAME, 2)).forceUpdate).toBe(true);
  });

  it("未知包名返回 NOT_FOUND 而不抛错", async () => {
    const result = await evaluateUpdate("com.unknown.app", 1);
    expect(result.hasUpdate).toBe(false);
    expect(result.reason).toBe("NOT_FOUND");
  });

  it("当前版本不能归档，非当前版本可归档且不能再设为当前", async () => {
    const app = await seedApp();
    const first = await draft(app, 1);
    const second = await draft(app, 2);
    await publish(first.id);
    await publish(second.id);

    await expect(archive(second.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await archive(first.id);
    await expect(setCurrent(first.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("更新版本元信息只改日志与更新策略，不动发布状态", async () => {
    const app = await seedApp();
    const release = await draft(app, 12, { changelog: "旧日志" });
    await publish(release.id);

    const updated = await updateReleaseMeta(release.id, {
      changelog: "  新日志  ",
      forceUpdate: true,
      minSupportedVersionCode: 10,
    });

    expect(updated.changelog).toBe("新日志");
    expect(updated.forceUpdate).toBe(true);
    expect(updated.minSupportedVersionCode).toBe(10);
    expect(updated.status).toBe("PUBLISHED");
    expect(updated.isCurrent).toBe(true);
    expect(updated.versionCode).toBe(12);
  });

  it("最低支持版本高于自身版本号时拒绝更新，传 null 可清除限制", async () => {
    const app = await seedApp();
    const release = await draft(app, 7, { minSupportedVersionCode: 5 });

    await expect(
      updateReleaseMeta(release.id, { minSupportedVersionCode: 8 }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const cleared = await updateReleaseMeta(release.id, { minSupportedVersionCode: null });
    expect(cleared.minSupportedVersionCode).toBeNull();
    // 未传的字段保持原值
    expect(cleared.changelog).toBe("");
  });

  it("空更新与超长更新日志都会被拒绝", async () => {
    const app = await seedApp();
    const release = await draft(app, 3);

    await expect(updateReleaseMeta(release.id, {})).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      updateReleaseMeta(release.id, { changelog: "a".repeat(4001) }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("创建草稿时最低支持版本不能高于本次版本号", async () => {
    const app = await seedApp();
    await expect(draft(app, 5, { minSupportedVersionCode: 6 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});
