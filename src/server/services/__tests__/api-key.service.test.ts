import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import { createApiKey, listApiKeys, resolveApiKey, revokeApiKey } from "../api-key.service";
import { createDeveloper } from "../developer.service";

/**
 * 创建测试开发者账号。
 * @param username 用户名
 * @returns 开发者记录
 */
async function seedDeveloper(username = "keydev") {
  return createDeveloper({ username, password: "password123" });
}

describe("开发者 API Key", () => {
  beforeEach(async () => {
    await prisma.apiKey.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
    await prisma.developer.deleteMany();
  });

  it("签发后可用明文解析到开发者，库中只存哈希", async () => {
    const developer = await seedDeveloper();
    const { key, record } = await createApiKey(developer.id, "CI 脚本");

    expect(key.startsWith("ak_")).toBe(true);
    expect(record.prefix).toBe(key.slice(0, 10));
    expect(record.revokedAt).toBeNull();

    const stored = await prisma.apiKey.findUniqueOrThrow({ where: { id: record.id } });
    expect(stored.keyHash).not.toBe(key);
    expect(stored.keyHash).toHaveLength(64);

    const owner = await resolveApiKey(key);
    expect(owner?.id).toBe(developer.id);
    expect(owner?.username).toBe(developer.username);

    const listed = await listApiKeys(developer.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).not.toHaveProperty("keyHash");
    // 校验一次后刷新最近使用时间
    expect(listed[0].lastUsedAt).not.toBeNull();
  });

  it("吊销后立即失效，重复吊销保持幂等", async () => {
    const developer = await seedDeveloper();
    const { key, record } = await createApiKey(developer.id, "临时");

    await revokeApiKey(developer.id, record.id);
    expect(await resolveApiKey(key)).toBeNull();
    await expect(revokeApiKey(developer.id, record.id)).resolves.toBeUndefined();
  });

  it("无效 Key、空备注与跨账号吊销都会被拒绝", async () => {
    const developer = await seedDeveloper("alice");
    const other = await seedDeveloper("bob");

    expect(await resolveApiKey("ak_not_exists")).toBeNull();
    await expect(createApiKey(developer.id, "   ")).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const { record } = await createApiKey(developer.id, "发布");
    await expect(revokeApiKey(other.id, record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("停用账号的 Key 立即不可用", async () => {
    const developer = await seedDeveloper();
    const { key } = await createApiKey(developer.id, "停用测试");
    await prisma.developer.update({ where: { id: developer.id }, data: { status: "DISABLED" } });
    expect(await resolveApiKey(key)).toBeNull();
  });
});
