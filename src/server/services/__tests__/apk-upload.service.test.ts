import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  abortApkUpload,
  completeApkUpload,
  getApkUploadStatus,
  initApkUpload,
  putApkChunk,
} from "../apk-upload.service";

/** 测试用分片大小：服务端允许的最小值 1 MB */
const MB = 1024 * 1024;

/** 测试期间创建的会话，结束后统一清理 */
const created: string[] = [];

/**
 * 计算分片摘要。
 * @param data 分片内容
 * @returns 十六进制摘要
 */
function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * 构造可区分的测试分片。
 * @param index 分片下标
 * @param size 字节数
 * @returns 分片内容
 */
function chunkOf(index: number, size: number): Buffer {
  return Buffer.alloc(size, 65 + index);
}

afterEach(async () => {
  for (const id of created.splice(0)) {
    await abortApkUpload(id, "tester").catch(() => undefined);
  }
});

describe("APK 分片上传", () => {
  it("初始化后可续传，缺片时 complete 返回缺失下标", async () => {
    const status = await initApkUpload({
      actor: "tester",
      filename: "demo.apk",
      fileSize: MB + 10,
      chunkSize: MB,
      maxBytes: 10 * MB,
    });
    created.push(status.uploadId);

    expect(status.totalChunks).toBe(2);
    expect(status.chunkSize).toBe(MB);
    expect(status.received).toEqual([]);

    const first = chunkOf(0, MB);
    await putApkChunk({
      id: status.uploadId,
      index: 0,
      data: first,
      actor: "tester",
      sha256: sha256(first),
    });

    const resumed = await initApkUpload({
      actor: "tester",
      filename: "demo.apk",
      fileSize: MB + 10,
      chunkSize: MB,
      maxBytes: 10 * MB,
      uploadId: status.uploadId,
    });
    expect(resumed.received).toEqual([0]);
    expect(resumed.uploadedBytes).toBe(MB);

    await expect(
      completeApkUpload({ id: status.uploadId, actor: "tester", maxBytes: 10 * MB }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: { missing: [1] } });
  });

  it("重复上传相同分片幂等，不同内容被拒绝", async () => {
    const status = await initApkUpload({
      actor: "tester",
      filename: "demo.apk",
      fileSize: MB,
      chunkSize: MB,
      maxBytes: 10 * MB,
    });
    created.push(status.uploadId);

    const data = chunkOf(0, MB);
    await putApkChunk({ id: status.uploadId, index: 0, data, actor: "tester" });
    const again = await putApkChunk({ id: status.uploadId, index: 0, data, actor: "tester" });
    expect(again.received).toEqual([0]);

    await expect(
      putApkChunk({ id: status.uploadId, index: 0, data: chunkOf(9, MB), actor: "tester" }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });

  it("分片大小或摘要不符会被拒绝", async () => {
    const status = await initApkUpload({
      actor: "tester",
      filename: "demo.apk",
      fileSize: MB,
      chunkSize: MB,
      maxBytes: 10 * MB,
    });
    created.push(status.uploadId);

    await expect(
      putApkChunk({ id: status.uploadId, index: 0, data: Buffer.from("ab"), actor: "tester" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await expect(
      putApkChunk({
        id: status.uploadId,
        index: 0,
        data: Buffer.alloc(MB, 1),
        actor: "tester",
        sha256: "0".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("其他账号不能读取或续传会话", async () => {
    const status = await initApkUpload({
      actor: "owner",
      filename: "demo.apk",
      fileSize: MB,
      chunkSize: MB,
      maxBytes: 10 * MB,
    });
    created.push(status.uploadId);

    await expect(getApkUploadStatus(status.uploadId, "someone")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      completeApkUpload({ id: status.uploadId, actor: "someone", maxBytes: 10 * MB }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("分片齐全但内容不是 APK 时，合并后解析失败", async () => {
    const status = await initApkUpload({
      actor: "tester",
      filename: "demo.apk",
      fileSize: 2 * MB + 2,
      chunkSize: MB,
      maxBytes: 10 * MB,
    });
    created.push(status.uploadId);

    for (const index of [0, 1, 2]) {
      const size = index === 2 ? 2 : MB;
      await putApkChunk({ id: status.uploadId, index, data: chunkOf(index, size), actor: "tester" });
    }

    await expect(
      completeApkUpload({ id: status.uploadId, actor: "tester", maxBytes: 10 * MB }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_TYPE" });
  });
});
