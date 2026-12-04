import type { App, Developer, Release } from "@prisma/client";
import { prisma } from "../db";
import {
  DEVELOPER_STATUSES,
  type AppAccessRole,
  type DeveloperStatus,
} from "../infra/constants";
import { AppError } from "../infra/errors";
import { hashPassword, verifyPassword } from "./auth.service";
import {
  createApp,
  listAppsByDeveloper,
  updateApp,
  type AppCardDto,
  type AppInput,
} from "./app.service";

/** 开发者用户名规则 */
const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

/** 开发者列表条目 */
export interface DeveloperListItem {
  id: string;
  username: string;
  displayName: string;
  status: DeveloperStatus;
  appCount: number;
  privateCount: number;
  /** 应用数量上限，0 表示不限制 */
  maxApps: number;
  /** 是否允许创建私有应用 */
  allowPrivateApps: boolean;
  createdAt: string;
}

/** 创建开发者输入 */
export interface CreateDeveloperInput {
  username: string;
  displayName?: string;
  password: string;
  /** 应用数量上限，0 表示不限制 */
  maxApps?: number;
  /** 是否允许把应用设为私有 */
  allowPrivateApps?: boolean;
}

/**
 * 校验开发者密码强度。
 * @param password 明文密码
 * @returns 无
 * @throws AppError 长度不足时抛出 VALIDATION_FAILED
 */
function assertPassword(password: string): void {
  if (password.length < 8) throw new AppError("VALIDATION_FAILED", "密码至少 8 位");
  if (password.length > 64) throw new AppError("VALIDATION_FAILED", "密码不能超过 64 位");
}

/**
 * 查询开发者列表，附带应用数量。
 * @returns 开发者列表（创建时间倒序）
 */
export async function listDevelopers(): Promise<DeveloperListItem[]> {
  const rows = await prisma.developer.findMany({
    orderBy: { createdAt: "desc" },
    include: { apps: { select: { visibility: true } } },
  });

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    status: row.status === "DISABLED" ? "DISABLED" : "ACTIVE",
    appCount: row.apps.length,
    privateCount: row.apps.filter((app) => app.visibility === "PRIVATE").length,
    maxApps: row.maxApps,
    allowPrivateApps: row.allowPrivateApps,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * 创建开发者账号。
 * @param input 用户名、显示名与初始密码
 * @returns 新建的开发者记录
 * @throws AppError 用户名不合法、重复或密码过弱时抛出
 */
export async function createDeveloper(input: CreateDeveloperInput): Promise<Developer> {
  const username = input.username.trim();
  if (!USERNAME_PATTERN.test(username)) {
    throw new AppError("VALIDATION_FAILED", "用户名仅允许 3-32 位字母、数字、下划线或连字符");
  }
  assertPassword(input.password);

  const exists = await prisma.developer.findUnique({ where: { username }, select: { id: true } });
  if (exists) throw new AppError("VALIDATION_FAILED", "该用户名已被其他开发者使用");

  return prisma.developer.create({
    data: {
      username,
      displayName: input.displayName?.trim() ?? "",
      passwordHash: await hashPassword(input.password),
      status: "ACTIVE",
      maxApps: input.maxApps ?? 0,
      allowPrivateApps: input.allowPrivateApps ?? true,
    },
  });
}

/**
 * 更新开发者的能力额度：应用数量上限与私有应用开关。
 * @param id 开发者 ID
 * @param input 需要更新的字段
 * @returns 更新后的开发者记录
 * @throws AppError 开发者不存在或额度非法时抛出
 */
export async function updateDeveloperPermissions(
  id: string,
  input: { maxApps?: number; allowPrivateApps?: boolean },
): Promise<Developer> {
  if (input.maxApps !== undefined) {
    if (!Number.isInteger(input.maxApps) || input.maxApps < 0 || input.maxApps > 10000) {
      throw new AppError("VALIDATION_FAILED", "应用上限必须为 0-10000 的整数，0 表示不限制");
    }
  }
  const exists = await prisma.developer.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw new AppError("NOT_FOUND", "开发者不存在");

  return prisma.developer.update({
    where: { id },
    data: {
      ...(input.maxApps !== undefined ? { maxApps: input.maxApps } : {}),
      ...(input.allowPrivateApps !== undefined
        ? { allowPrivateApps: input.allowPrivateApps }
        : {}),
    },
  });
}

/**
 * 校验开发者能否创建指定可见性的应用。
 * @param developerId 开发者 ID
 * @param visibility 目标可见性
 * @param extraSlots 额外占用名额（批量创建时预留）
 * @returns 无
 * @throws AppError 超出应用额度或未开放私有应用时抛出 FORBIDDEN
 */
async function assertDeveloperCanCreateApp(
  developerId: string,
  visibility: "PUBLIC" | "PRIVATE",
  extraSlots = 0,
): Promise<void> {
  const developer = await prisma.developer.findUnique({
    where: { id: developerId },
    select: { maxApps: true, allowPrivateApps: true },
  });
  if (!developer) throw new AppError("NOT_FOUND", "开发者不存在");
  if (visibility === "PRIVATE" && !developer.allowPrivateApps) {
    throw new AppError("FORBIDDEN", "管理员未开放私有应用，请创建公开应用");
  }
  if (developer.maxApps > 0) {
    const count = await prisma.app.count({ where: { developerId } });
    if (count + extraSlots >= developer.maxApps) {
      throw new AppError("FORBIDDEN", `应用数量已达上限（${developer.maxApps}），请联系管理员调整额度`);
    }
  }
}

/**
 * 按 ID 查询开发者。
 * @param id 开发者 ID
 * @returns 开发者记录
 * @throws AppError 不存在时抛出 NOT_FOUND
 */
export async function getDeveloperById(id: string): Promise<Developer> {
  const developer = await prisma.developer.findUnique({ where: { id } });
  if (!developer) throw new AppError("NOT_FOUND", "开发者不存在");
  return developer;
}

/**
 * 启用或停用开发者账号。
 * @param id 开发者 ID
 * @param status 目标状态
 * @returns 更新后的开发者记录
 * @throws AppError 状态非法或开发者不存在时抛出
 */
export async function setDeveloperStatus(id: string, status: string): Promise<Developer> {
  if (!(DEVELOPER_STATUSES as readonly string[]).includes(status)) {
    throw new AppError("VALIDATION_FAILED", "状态仅支持 ACTIVE 或 DISABLED");
  }
  await getDeveloperById(id);
  return prisma.developer.update({ where: { id }, data: { status } });
}

/**
 * 管理员重置开发者密码（无需当前密码）。
 * @param id 开发者 ID
 * @param newPassword 新明文密码
 * @returns 无
 * @throws AppError 开发者不存在或密码过弱时抛出
 */
export async function resetDeveloperPassword(id: string, newPassword: string): Promise<void> {
  assertPassword(newPassword);
  await getDeveloperById(id);
  await prisma.developer.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(newPassword),
      // 重置密码后强制所有旧会话下线
      tokenVersion: { increment: 1 },
    },
  });
}

/** 开发者资料更新输入 */
export interface UpdateDeveloperProfileInput {
  /** 登录账户名称 */
  username: string;
  /** 展示名称 */
  displayName: string;
}

/**
 * 更新开发者资料：账户名称与显示名。
 * 账户名称用于登录，修改后需使用新名称登录；会话按开发者 ID 绑定，不会立即失效。
 * @param id 开发者 ID
 * @param input 新的账户名称与显示名
 * @returns 更新后的开发者记录
 * @throws AppError 用户名不合规、重复或开发者不存在时抛出
 */
export async function updateDeveloperProfile(
  id: string,
  input: UpdateDeveloperProfileInput,
): Promise<Developer> {
  const username = input.username.trim();
  if (!USERNAME_PATTERN.test(username)) {
    throw new AppError("VALIDATION_FAILED", "账户名称仅允许 3-32 位字母、数字、下划线或连字符");
  }

  await getDeveloperById(id);
  const exists = await prisma.developer.findFirst({
    where: { username, NOT: { id } },
    select: { id: true },
  });
  if (exists) throw new AppError("VALIDATION_FAILED", "该账户名称已被其他开发者使用");

  return prisma.developer.update({
    where: { id },
    data: { username, displayName: input.displayName.trim().slice(0, 40) },
  });
}

/**
 * 开发者自行修改密码：校验当前密码后写入新哈希。
 * @param id 开发者 ID
 * @param currentPassword 当前明文密码
 * @param newPassword 新明文密码
 * @returns 无
 * @throws AppError 密码不合规、账号不存在或当前密码错误时抛出
 */
export async function changeDeveloperPassword(
  id: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  assertPassword(newPassword);
  if (newPassword === currentPassword) {
    throw new AppError("VALIDATION_FAILED", "新密码不能与当前密码相同");
  }

  const developer = await getDeveloperById(id);
  if (!(await verifyPassword(currentPassword, developer.passwordHash))) {
    throw new AppError("UNAUTHORIZED", "当前密码不正确");
  }

  await prisma.developer.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(newPassword),
      // 改密后所有已签发会话立即失效
      tokenVersion: { increment: 1 },
    },
  });
}

/**
 * 解析开发者对应用的访问角色：归属者为 OWNER，协作者按授权返回 EDITOR / VIEWER。
 * @param appId 应用 ID
 * @param developerId 开发者 ID
 * @returns 应用记录与访问角色
 * @throws AppError 应用不存在或开发者无任何访问权时抛出 FORBIDDEN
 */
export async function getDeveloperAppAccess(
  appId: string,
  developerId: string,
): Promise<{ app: App; role: AppAccessRole }> {
  const app = await prisma.app.findUnique({
    where: { id: appId },
    include: { collaborators: { where: { developerId }, select: { role: true } } },
  });
  if (!app) throw new AppError("FORBIDDEN", "无权访问该应用");
  if (app.developerId === developerId) return { app, role: "OWNER" };

  const collaborator = app.collaborators[0];
  if (!collaborator) throw new AppError("FORBIDDEN", "无权访问该应用");
  return { app, role: collaborator.role === "VIEWER" ? "VIEWER" : "EDITOR" };
}

/**
 * 校验应用访问权限：归属者或协作者均可读取。
 * @param appId 应用 ID
 * @param developerId 开发者 ID
 * @returns 应用记录
 * @throws AppError 应用不存在或无访问权时抛出 FORBIDDEN
 */
export async function assertDeveloperApp(appId: string, developerId: string): Promise<App> {
  return (await getDeveloperAppAccess(appId, developerId)).app;
}

/**
 * 校验应用写权限：归属者或可编辑协作者（EDITOR）。
 * @param appId 应用 ID
 * @param developerId 开发者 ID
 * @returns 应用记录
 * @throws AppError 应用不存在、无访问权或仅只读协作者时抛出 FORBIDDEN
 */
export async function assertDeveloperAppWrite(appId: string, developerId: string): Promise<App> {
  const { app, role } = await getDeveloperAppAccess(appId, developerId);
  if (role === "VIEWER") throw new AppError("FORBIDDEN", "只读协作者无权修改该应用");
  return app;
}

/**
 * 校验版本归属：版本所属应用必须归属该开发者。
 * @param releaseId 版本 ID
 * @param developerId 开发者 ID
 * @returns 版本记录
 * @throws AppError 版本不存在或不属于该开发者时抛出
 */
export async function assertDeveloperRelease(
  releaseId: string,
  developerId: string,
): Promise<Release> {
  const release = await prisma.release.findUnique({ where: { id: releaseId } });
  if (!release) throw new AppError("NOT_FOUND", "版本不存在");

  const { role } = await getDeveloperAppAccess(release.appId, developerId).catch(() => {
    throw new AppError("FORBIDDEN", "无权操作该版本");
  });
  if (role === "VIEWER") throw new AppError("FORBIDDEN", "只读协作者无权操作该版本");
  return release;
}

/**
 * 校验开发者能否接收应用归属：账号需启用，且未超出应用额度、具备私有应用权限。
 * @param developerId 目标开发者 ID，null 表示收回管理员管理，无需校验
 * @param appId 待转移应用 ID，统计额度时排除自身
 * @param visibility 应用的可见性
 * @returns 无
 * @throws AppError 目标不存在、已停用或额度不足时抛出
 */
export async function assertDeveloperCanReceiveApp(
  developerId: string | null,
  appId: string,
  visibility: "PUBLIC" | "PRIVATE",
): Promise<void> {
  if (!developerId) return;

  const developer = await prisma.developer.findUnique({
    where: { id: developerId },
    select: { status: true, maxApps: true, allowPrivateApps: true },
  });
  if (!developer) throw new AppError("VALIDATION_FAILED", "目标开发者不存在");
  if (developer.status !== "ACTIVE") {
    throw new AppError("FORBIDDEN", "目标开发者已停用，无法接收应用");
  }
  if (visibility === "PRIVATE" && !developer.allowPrivateApps) {
    throw new AppError("FORBIDDEN", "目标开发者未开放私有应用，无法接收私有应用");
  }
  if (developer.maxApps > 0) {
    const count = await prisma.app.count({
      where: { developerId, NOT: { id: appId } },
    });
    if (count >= developer.maxApps) {
      throw new AppError(
        "FORBIDDEN",
        `目标开发者应用数量已达上限（${developer.maxApps}），请先调整额度`,
      );
    }
  }
}

/**
 * 查询某开发者的应用列表。
 * @param developerId 开发者 ID
 * @returns 应用卡片数组（更新时间倒序）
 */
export async function listDeveloperApps(developerId: string): Promise<AppCardDto[]> {
  return listAppsByDeveloper(developerId);
}

/**
 * 开发者创建应用，强制写入归属开发者，可见性由开发者选择。
 * @param developerId 开发者 ID
 * @param input 应用字段（不含归属与置顶）
 * @returns 新建的应用记录
 */
export async function createDeveloperApp(
  developerId: string,
  input: Omit<AppInput, "developerId" | "pinned">,
): Promise<App> {
  const visibility = input.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC";
  await assertDeveloperCanCreateApp(developerId, visibility);
  return createApp({
    ...input,
    developerId,
    visibility,
    pinned: false,
  });
}

/**
 * 开发者更新自己的应用，仅允许基础资料字段。
 * @param developerId 开发者 ID
 * @param appId 应用 ID
 * @param input 可更新字段
 * @returns 更新后的应用记录
 * @throws AppError 应用不属于该开发者时抛出 FORBIDDEN
 */
export async function updateDeveloperApp(
  developerId: string,
  appId: string,
  input: Partial<Omit<AppInput, "developerId" | "pinned">>,
): Promise<App> {
  await assertDeveloperAppWrite(appId, developerId);
  if (input.visibility === "PRIVATE") {
    const developer = await prisma.developer.findUnique({
      where: { id: developerId },
      select: { allowPrivateApps: true },
    });
    if (!developer?.allowPrivateApps) {
      throw new AppError("FORBIDDEN", "管理员未开放私有应用，无法把该应用设为私有");
    }
  }
  return updateApp(appId, input);
}
