import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { App } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { resetEnvCache } from "../../infra/env";
import { resolveStoredPath } from "../../infra/paths";
import { createApp } from "../app.service";
import { applyPatch, buildPatch, getOrCreatePatch } from "../patch.service";

const workDir = path.join(os.tmpdir(), `appstore-patch-test-${randomUUID()}`);
const PACKAGE_NAME = "com.demo.patch";

/**
 * 生成确定性的伪随机数据，模拟 APK 字节流。
 * @param seed 随机种子
 * @param length 字节数
 * @returns 数据缓冲
 */
function pseudoRandom(seed: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    buffer[i] = state >>> 24;
  }
  return buffer;
}

/**
 * 计算 SHA-256 十六进制摘要。
 * @param buffer 数据
 * @returns 摘要
 */
function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * 创建测试用 Android 应用。
 * @returns 应用记录
 */
async function seedApp(): Promise<App> {
  return createApp({
    slug: "patch-demo",
    name: "补丁样例",
    summary: "测试增量更新",
    type: "ANDROID",
    category: "工具",
    packageName: PACKAGE_NAME,
  });
}

/**
 * 写入版本安装包并创建版本记录。
 * @param app 所属应用
 * @param versionCode 版本号
 * @param buffer 安装包内容
 * @returns 版本记录
 */
async function seedRelease(app: App, versionCode: number, buffer: Buffer) {
  const storedPath = `apks/${app.id}/${versionCode}.apk`;
  const absolutePath = resolveStoredPath(storedPath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);

  return prisma.release.create({
    data: {
      appId: app.id,
      versionName: `1.0.${versionCode}`,
      versionCode,
      filePath: storedPath,
      fileSize: buffer.length,
      sha256: sha256Hex(buffer),
      status: "PUBLISHED",
      isCurrent: false,
    },
  });
}

describe("增量补丁服务", () => {
  beforeEach(async () => {
    resetEnvCache();
    process.env.BASE_URL = "http://127.0.0.1:3000";
    process.env.DATABASE_URL = "file:../data/test.db";
    process.env.DOWNLOAD_SIGN_SECRET = "s".repeat(32);
    process.env.SESSION_SECRET = "t".repeat(32);
    process.env.STORAGE_DIR = workDir;

    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
  });

  afterAll(async () => {
    await fs.rm(workDir, { recursive: true, force: true });
  });

  it("内容相同时补丁极小且可完整重建", () => {
    const oldBuffer = pseudoRandom(1, 64 * 1024);
    const newBuffer = Buffer.from(oldBuffer);

    const patch = buildPatch(oldBuffer, newBuffer);
    expect(patch.length).toBeLessThan(256);
    expect(applyPatch(oldBuffer, patch).equals(newBuffer)).toBe(true);
  });

  it("中间插入内容时用 COPY + INSERT 重建新包", () => {
    const oldBuffer = pseudoRandom(2, 200 * 1024);
    const inserted = pseudoRandom(3, 1024);
    const split = 90 * 1024;
    const newBuffer = Buffer.concat([
      oldBuffer.subarray(0, split),
      inserted,
      oldBuffer.subarray(split),
    ]);

    const patch = buildPatch(oldBuffer, newBuffer);
    // 字节整体后移，旧分块无法直接命中，补丁仍需小于新包
    expect(patch.length).toBeLessThan(newBuffer.length * 0.6);
    expect(applyPatch(oldBuffer, patch).equals(newBuffer)).toBe(true);
  });

  it("补丁损坏或旧包长度不符时拒绝重建", () => {
    const oldBuffer = pseudoRandom(4, 16 * 1024);
    const newBuffer = pseudoRandom(5, 16 * 1024);
    const patch = buildPatch(oldBuffer, newBuffer);

    expect(() => applyPatch(pseudoRandom(6, 16 * 1024 + 1), patch)).toThrowError(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
    expect(() => applyPatch(oldBuffer, patch.subarray(0, 8))).toThrowError(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
    // 含 COPY 记录的补丁，用长度一致但内容不同的旧包重建会得到错误内容，由客户端 SHA-256 校验兜底
    const modified = Buffer.from(oldBuffer);
    modified[5000] = modified[5000] ^ 0xff;
    const copyPatch = buildPatch(oldBuffer, modified);
    expect(applyPatch(pseudoRandom(6, 16 * 1024), copyPatch).equals(modified)).toBe(false);
  });

  it("没有源版本时返回不可用", async () => {
    const app = await seedApp();
    const target = await seedRelease(app, 3, pseudoRandom(7, 32 * 1024));

    const result = await getOrCreatePatch(target, 2);
    expect(result).toEqual({ available: false, reason: "NO_SOURCE" });
  });

  it("生成补丁后复用缓存并记录摘要", async () => {
    const app = await seedApp();
    const oldBuffer = pseudoRandom(8, 120 * 1024);
    const newBuffer = Buffer.concat([oldBuffer.subarray(0, 50 * 1024), pseudoRandom(9, 512), oldBuffer.subarray(50 * 1024)]);
    const source = await seedRelease(app, 1, oldBuffer);
    const target = await seedRelease(app, 2, newBuffer);

    const first = await getOrCreatePatch(target, source.versionCode);
    expect(first.available).toBe(true);
    if (!first.available) return;
    expect(first.targetSha256).toBe(target.sha256);
    expect(first.sourceSha256).toBe(source.sha256);
    expect(first.size).toBeGreaterThan(0);

    const cachedPath = resolveStoredPath(`patches/${app.id}/1-to-2.aspatch`);
    const stored = await fs.readFile(cachedPath);
    expect(sha256Hex(stored)).toBe(first.sha256);
    expect(applyPatch(oldBuffer, stored).equals(newBuffer)).toBe(true);

    const second = await getOrCreatePatch(target, source.versionCode);
    expect(second.available).toBe(true);
    if (!second.available) return;
    expect(second.sha256).toBe(first.sha256);
  });

  it("补丁接近新包体积时判为不划算", async () => {
    const app = await seedApp();
    const oldBuffer = pseudoRandom(10, 32 * 1024);
    const newBuffer = pseudoRandom(11, 32 * 1024);
    const source = await seedRelease(app, 1, oldBuffer);
    const target = await seedRelease(app, 2, newBuffer);

    const result = await getOrCreatePatch(target, source.versionCode);
    expect(result).toEqual({ available: false, reason: "PATCH_TOO_LARGE" });
  });
});
