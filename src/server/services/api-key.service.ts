import { createHash, randomBytes } from "node:crypto";
import type { ApiKey } from "@prisma/client";
import { prisma } from "../db";
import { AppError } from "../infra/errors";

/** 明文 Key 前缀，便于在日志与列表中识别 */
export const API_KEY_PREFIX = "ak_";

/** 单个开发者最多可同时持有的有效 Key 数量 */
export const MAX_API_KEYS_PER_DEVELOPER = 10;

/** 备注名最大长度 */
const MAX_NAME_LENGTH = 32;

/** API Key 列表条目 */
export interface ApiKeyDto {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/**
 * 计算 Key 的 SHA-256 摘要，数据库只保存摘要。
 * @param key 明文 Key
 * @returns 十六进制摘要
 */
function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * 将数据库记录转换为列表条目。
 * @param record Key 记录
 * @returns 不含哈希的条目
 */
function toDto(record: ApiKey): ApiKeyDto {
  return {
    id: record.id,
    name: record.name,
    prefix: record.prefix,
    createdAt: record.createdAt.toISOString(),
    lastUsedAt: record.lastUsedAt?.toISOString() ?? null,
    revokedAt: record.revokedAt?.toISOString() ?? null,
  };
}

/**
 * 列出开发者持有的全部 Key（含已吊销，便于追溯）。
 * @param developerId 开发者 ID
 * @returns Key 列表，创建时间倒序
 */
export async function listApiKeys(developerId: string): Promise<ApiKeyDto[]> {
  const records = await prisma.apiKey.findMany({
    where: { developerId },
    orderBy: { createdAt: "desc" },
  });
  return records.map(toDto);
}

/**
 * 为开发者签发一枚 API Key，明文仅在本次响应中返回。
 * @param developerId 开发者 ID
 * @param name 备注名
 * @returns 明文 Key 与记录条目
 * @throws AppError 备注名非法或有效 Key 数量超限时抛出
 */
export async function createApiKey(
  developerId: string,
  name: string,
): Promise<{ key: string; record: ApiKeyDto }> {
  const trimmed = name.trim();
  if (!trimmed) throw new AppError("VALIDATION_FAILED", "请填写 Key 用途备注");
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new AppError("VALIDATION_FAILED", `备注不能超过 ${MAX_NAME_LENGTH} 字`);
  }

  const active = await prisma.apiKey.count({ where: { developerId, revokedAt: null } });
  if (active >= MAX_API_KEYS_PER_DEVELOPER) {
    throw new AppError(
      "VALIDATION_FAILED",
      `最多同时持有 ${MAX_API_KEYS_PER_DEVELOPER} 枚有效 Key，请先吊销不用的 Key`,
    );
  }

  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const record = await prisma.apiKey.create({
    data: {
      name: trimmed,
      prefix: key.slice(0, 10),
      keyHash: hashApiKey(key),
      developerId,
    },
  });

  return { key, record: toDto(record) };
}

/**
 * 吊销指定 Key，重复调用保持幂等。
 * @param developerId 开发者 ID
 * @param id Key ID
 * @returns 无
 * @throws AppError Key 不存在或不属于该开发者时抛出 NOT_FOUND
 */
export async function revokeApiKey(developerId: string, id: string): Promise<void> {
  const record = await prisma.apiKey.findFirst({ where: { id, developerId } });
  if (!record) throw new AppError("NOT_FOUND", "API Key 不存在");
  if (record.revokedAt) return;

  await prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
}

/**
 * 校验 Bearer 传入的明文 Key，并刷新最近使用时间。
 * @param key 明文 Key
 * @returns 所属开发者信息；无效、已吊销或账号停用时返回 null
 */
export async function resolveApiKey(
  key: string,
): Promise<{ id: string; username: string; tokenVersion: number } | null> {
  const record = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(key) },
    include: {
      developer: { select: { id: true, username: true, status: true, tokenVersion: true } },
    },
  });

  if (!record || record.revokedAt || record.developer.status !== "ACTIVE") return null;

  await prisma.apiKey
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);

  return {
    id: record.developer.id,
    username: record.developer.username,
    tokenVersion: record.developer.tokenVersion,
  };
}
