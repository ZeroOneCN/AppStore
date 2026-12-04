import type { AppCollaborator } from "@prisma/client";
import { prisma } from "../db";
import {
  COLLABORATOR_ROLES,
  type CollaboratorRole,
} from "../infra/constants";
import { AppError } from "../infra/errors";

/** 协作者列表条目 */
export interface CollaboratorDto {
  id: string;
  developerId: string;
  username: string;
  displayName: string;
  role: CollaboratorRole;
  createdAt: string;
}

/**
 * 将数据库记录转换为协作者条目。
 * @param record 协作者记录（含开发者信息）
 * @returns 协作者条目
 */
function toDto(
  record: AppCollaborator & {
    developer: { id: string; username: string; displayName: string };
  },
): CollaboratorDto {
  return {
    id: record.id,
    developerId: record.developerId,
    username: record.developer.username,
    displayName: record.developer.displayName,
    role: record.role === "VIEWER" ? "VIEWER" : "EDITOR",
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * 查询应用的协作者列表。
 * @param appId 应用 ID
 * @returns 协作者列表（创建时间正序）
 */
export async function listCollaborators(appId: string): Promise<CollaboratorDto[]> {
  const rows = await prisma.appCollaborator.findMany({
    where: { appId },
    orderBy: { createdAt: "asc" },
    include: { developer: { select: { id: true, username: true, displayName: true } } },
  });
  return rows.map(toDto);
}

/**
 * 按 ID 或用户名解析开发者。
 * @param ref 开发者 ID 或用户名
 * @returns 开发者记录
 * @throws AppError 未填写或找不到时抛出
 */
async function resolveDeveloper(ref: string) {
  const keyword = ref.trim();
  if (!keyword) throw new AppError("VALIDATION_FAILED", "请选择或填写开发者");
  const developer = await prisma.developer.findFirst({
    where: { OR: [{ id: keyword }, { username: keyword }] },
    select: { id: true, username: true, displayName: true, status: true },
  });
  if (!developer) throw new AppError("NOT_FOUND", "开发者不存在");
  return developer;
}

/**
 * 添加或更新应用协作者。
 * @param appId 应用 ID
 * @param developerRef 开发者 ID 或用户名
 * @param role 协作者角色
 * @returns 协作者条目
 * @throws AppError 应用或开发者不存在、账号停用、角色非法或添加归属者时抛出
 */
export async function addCollaborator(
  appId: string,
  developerRef: string,
  role: CollaboratorRole,
): Promise<CollaboratorDto> {
  if (!(COLLABORATOR_ROLES as readonly string[]).includes(role)) {
    throw new AppError("VALIDATION_FAILED", "协作角色仅支持 EDITOR 或 VIEWER");
  }

  const app = await prisma.app.findUnique({
    where: { id: appId },
    select: { id: true, developerId: true },
  });
  if (!app) throw new AppError("NOT_FOUND", "应用不存在");

  const developer = await resolveDeveloper(developerRef);
  if (developer.status !== "ACTIVE") {
    throw new AppError("FORBIDDEN", "该开发者已停用，无法添加为协作者");
  }
  if (developer.id === app.developerId) {
    throw new AppError("VALIDATION_FAILED", "归属者已拥有完整管理权限，无需添加为协作者");
  }

  const record = await prisma.appCollaborator.upsert({
    where: { appId_developerId: { appId, developerId: developer.id } },
    create: { appId, developerId: developer.id, role },
    update: { role },
    include: { developer: { select: { id: true, username: true, displayName: true } } },
  });
  return toDto(record);
}

/**
 * 移除应用协作者，重复调用保持幂等。
 * @param appId 应用 ID
 * @param developerRef 开发者 ID 或用户名
 * @returns 无
 * @throws AppError 开发者不存在时抛出 NOT_FOUND
 */
export async function removeCollaborator(appId: string, developerRef: string): Promise<void> {
  const developer = await resolveDeveloper(developerRef);
  await prisma.appCollaborator.deleteMany({
    where: { appId, developerId: developer.id },
  });
}
