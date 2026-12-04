import { createHash, randomBytes } from "node:crypto";
import type { ApiKey } from "@prisma/client";
import { prisma } from "../db";
import { API_KEY_SCOPES, type ApiKeyScope } from "../infra/constants";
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
  /** 权限范围：FULL 可读写 / READ 只读 */
  scope: ApiKeyScope;
  /** 仅允许操作的应用 ID，为空表示不限制 */
  appId: string | null;
  /** 应用名称，便于列表直接展示 */
  appName: string | null;
  /** 到期时间，为空表示永久有效 */
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** 签发参数 */
export interface CreateApiKeyOptions {
  /** 仅允许操作的应用；需为归属本人或可编辑协作的应用 */
  appId?: string | null;
  /** 到期时间，必须晚于当前时间 */
  expiresAt?: Date | null;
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
 * @param record Key 记录，可附带应用名称
 * @returns 不含哈希的条目
 */
function toDto(record: ApiKey & { app?: { name: string } | null }): ApiKeyDto {
  return {
    id: record.id,
    name: record.name,
    prefix: record.prefix,
    scope: record.scope === "READ" ? "READ" : "FULL",
    appId: record.appId ?? null,
    appName: record.app?.name ?? null,
    expiresAt: record.expiresAt?.toISOString() ?? null,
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
    include: { app: { select: { name: true } } },
  });
  return records.map(toDto);
}

/**
 * 为开发者签发一枚 API Key，明文仅在本次响应中返回。
 * @param developerId 开发者 ID
 * @param name 备注名
 * @param scope 权限范围，默认完整读写
 * @param options 应用范围与到期时间
 * @returns 明文 Key 与记录条目
 * @throws AppError 备注名、权限范围、应用或有效期非法、数量超限时抛出
 */
export async function createApiKey(
  developerId: string,
  name: string,
  scope: ApiKeyScope = "FULL",
  options: CreateApiKeyOptions = {},
): Promise<{ key: string; record: ApiKeyDto }> {
  const trimmed = name.trim();
  if (!trimmed) throw new AppError("VALIDATION_FAILED", "请填写 Key 用途备注");
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new AppError("VALIDATION_FAILED", `备注不能超过 ${MAX_NAME_LENGTH} 字`);
  }
  if (!(API_KEY_SCOPES as readonly string[]).includes(scope)) {
    throw new AppError("VALIDATION_FAILED", "权限范围仅支持 FULL 或 READ");
  }

  const appId = options.appId?.trim() || null;
  if (appId) await assertKeyAppAccess(developerId, appId);

  const expiresAt = options.expiresAt ?? null;
  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    throw new AppError("VALIDATION_FAILED", "有效期必须晚于当前时间");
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
      scope,
      developerId,
      appId,
      expiresAt,
    },
    include: { app: { select: { name: true } } },
  });

  return { key, record: toDto(record) };
}

/**
 * 校验 Key 的应用范围：应用需存在，且开发者是归属者或可编辑协作者。
 * @param developerId 开发者 ID
 * @param appId 应用 ID
 * @returns 无
 * @throws AppError 应用不存在或无写权限时抛出
 */
async function assertKeyAppAccess(developerId: string, appId: string): Promise<void> {
  const app = await prisma.app.findUnique({
    where: { id: appId },
    select: {
      developerId: true,
      collaborators: { where: { developerId }, select: { role: true } },
    },
  });
  if (!app) throw new AppError("NOT_FOUND", "应用不存在");
  const isOwner = app.developerId === developerId;
  const isEditor = app.collaborators[0]?.role === "EDITOR";
  if (!isOwner && !isEditor) {
    throw new AppError("FORBIDDEN", "只能为归属自己或可编辑的应用签发 Key");
  }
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
 * 一键轮换：吊销旧 Key 并签发一枚配置相同（范围、应用、有效期）的新 Key。
 * @param developerId 开发者 ID
 * @param id 待轮换的 Key ID
 * @returns 新明文 Key 与记录条目
 * @throws AppError Key 不存在、已吊销或已过期时抛出
 */
export async function rotateApiKey(
  developerId: string,
  id: string,
): Promise<{ key: string; record: ApiKeyDto }> {
  const old = await prisma.apiKey.findFirst({ where: { id, developerId } });
  if (!old) throw new AppError("NOT_FOUND", "API Key 不存在");
  if (old.revokedAt) throw new AppError("VALIDATION_FAILED", "已吊销的 Key 不能轮换");
  if (old.expiresAt && old.expiresAt.getTime() <= Date.now()) {
    throw new AppError("VALIDATION_FAILED", "Key 已过期，请重新签发");
  }

  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const record = await prisma.$transaction(async (tx) => {
    await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    return tx.apiKey.create({
      data: {
        name: old.name,
        prefix: key.slice(0, 10),
        keyHash: hashApiKey(key),
        scope: old.scope,
        developerId,
        appId: old.appId,
        expiresAt: old.expiresAt,
      },
      include: { app: { select: { name: true } } },
    });
  });

  return { key, record: toDto(record) };
}

/**
 * 校验 Bearer 传入的明文 Key，并刷新最近使用时间。
 * @param key 明文 Key
 * @returns 所属开发者、权限范围、应用范围与到期时间；无效、已吊销、已过期或账号停用时返回 null
 */
export async function resolveApiKey(key: string): Promise<{
  id: string;
  username: string;
  tokenVersion: number;
  scope: ApiKeyScope;
  appId: string | null;
  expiresAt: Date | null;
} | null> {
  const record = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(key) },
    include: {
      developer: { select: { id: true, username: true, status: true, tokenVersion: true } },
    },
  });

  if (!record || record.revokedAt || record.developer.status !== "ACTIVE") return null;
  if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) return null;

  await prisma.apiKey
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);

  return {
    id: record.developer.id,
    username: record.developer.username,
    tokenVersion: record.developer.tokenVersion,
    scope: record.scope === "READ" ? "READ" : "FULL",
    appId: record.appId ?? null,
    expiresAt: record.expiresAt ?? null,
  };
}
