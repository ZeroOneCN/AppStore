import type { App, Release } from "@prisma/client";
import { prisma } from "../db";
import { AppError } from "../infra/errors";
import { signDownloadPath } from "./signing.service";
import { removePatchesForVersion } from "./patch.service";
import { removeStoredFile, storedFileExists } from "./storage.service";
import { isApkSection, listApkSectionKeys } from "./section.service";

/** 一键清理旧版本时保留的最新版本数量 */
export const RELEASE_KEEP_LATEST = 10;

/** 未发布草稿的保留时长：超过后连同服务器文件一起自动删除 */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/** 一键清理结果 */
export interface PruneReleasesResult {
  /** 已删除的版本数量 */
  removed: number;
  /** 释放的安装包体积（字节） */
  freedBytes: number;
  /** 清理后剩余的版本数量 */
  kept: number;
  /** 删除失败的版本及原因 */
  failed: Array<{ versionName: string; reason: string }>;
}

/** 创建版本草稿的输入 */
export interface CreateDraftInput {
  appId: string;
  packageName: string;
  versionCode: number;
  versionName: string;
  minSdk: number | null;
  signFingerprint: string | null;
  /** 以存储根目录为基准的相对路径 */
  filePath: string;
  fileSize: number;
  sha256: string;
  /** 上传者标记：admin 或 dev:<username> */
  uploadedBy?: string | null;
  changelog?: string;
  forceUpdate?: boolean;
  minSupportedVersionCode?: number | null;
}

/** 覆盖既有版本的输入 */
export interface OverwriteReleaseInput {
  /** 待覆盖版本 ID */
  releaseId: string;
  versionName: string;
  /** 以存储根目录为基准的相对路径 */
  filePath: string;
  fileSize: number;
  sha256: string;
  signFingerprint: string | null;
  minSdk: number | null;
  changelog?: string;
  /** 上传者标记：admin 或 dev:<username> */
  uploadedBy?: string | null;
  /** 覆盖后是否立即发布为当前版本 */
  publish: boolean;
  /** 是否强制更新；缺省保留原值 */
  forceUpdate?: boolean;
  /** 最低支持版本号；缺省保留原值，显式传 null 表示清除限制 */
  minSupportedVersionCode?: number | null;
}

/** 更新版本元信息的输入，字段缺省表示不修改 */
export interface UpdateReleaseMetaInput {
  changelog?: string;
  forceUpdate?: boolean;
  minSupportedVersionCode?: number | null;
  /** 发布通道：stable | beta */
  channel?: ReleaseChannel;
  /** 灰度放量百分比 0-100 */
  rolloutPercent?: number;
}

/** 发布通道 */
export type ReleaseChannel = "stable" | "beta";

/** 支持的发布通道 */
export const RELEASE_CHANNELS: readonly ReleaseChannel[] = ["stable", "beta"] as const;

/**
 * 判断设备是否命中灰度放量。
 * 以应用 ID 与设备标识做稳定哈希，同一设备在同一版本上的结果恒定。
 * @param appId 应用 ID
 * @param deviceId 设备标识，缺失时按未命中处理
 * @param percent 放量百分比 0-100
 * @returns 是否推送该版本
 */
export function isInRollout(appId: string, deviceId: string | undefined, percent: number): boolean {
  if (percent >= 100) return true;
  if (percent <= 0 || !deviceId) return false;
  const seed = `${appId}:${deviceId}`;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100 < percent;
}

/** 更新日志最大长度（字符） */
export const MAX_CHANGELOG_LENGTH = 4000;

/** 版本接口 DTO，后台与开发者接口共用 */
export interface ReleaseDto {
  id: string;
  versionName: string;
  versionCode: number;
  changelog: string;
  fileSize: number;
  sha256: string;
  minSdk: number | null;
  forceUpdate: boolean;
  minSupportedVersionCode: number | null;
  channel: ReleaseChannel;
  rolloutPercent: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  isCurrent: boolean;
  downloadCount: number;
  uploadedBy: string | null;
  publishedAt: string | null;
  createdAt: string;
}

/**
 * 将版本记录转换为接口 DTO。
 * @param release 版本记录
 * @returns 统一结构的版本信息
 */
export function toReleaseDto(release: Release): ReleaseDto {
  return {
    id: release.id,
    versionName: release.versionName,
    versionCode: release.versionCode,
    changelog: release.changelog,
    fileSize: release.fileSize,
    sha256: release.sha256,
    minSdk: release.minSdk,
    forceUpdate: release.forceUpdate,
    minSupportedVersionCode: release.minSupportedVersionCode,
    channel: release.channel === "beta" ? "beta" : "stable",
    rolloutPercent: release.rolloutPercent,
    status:
      release.status === "PUBLISHED" || release.status === "ARCHIVED" ? release.status : "DRAFT",
    isCurrent: release.isCurrent,
    downloadCount: release.downloadCount,
    uploadedBy: release.uploadedBy,
    publishedAt: release.publishedAt?.toISOString() ?? null,
    createdAt: release.createdAt.toISOString(),
  };
}

/** 更新检查结果 */
export interface UpdateCheckResult {
  hasUpdate: boolean;
  forceUpdate: boolean;
  reason: "NOT_FOUND" | null;
  latest: {
    /** 版本 ID，用于换取增量补丁与下载短链 */
    id: string;
    versionName: string;
    versionCode: number;
    changelog: string;
    fileSize: number;
    sha256: string;
    minSdk: number | null;
    minSupportedVersionCode: number | null;
    downloadUrl: string;
    publishedAt: string | null;
  } | null;
}

/**
 * 创建版本草稿，校验包名一致与版本号唯一。
 * @param input 版本字段
 * @returns 新建的版本记录
 * @throws AppError 应用不存在、类型不符、包名不一致或版本号重复时抛出
 */
export async function createDraft(input: CreateDraftInput): Promise<Release> {
  const app = await prisma.app.findUnique({ where: { id: input.appId } });
  if (!app) throw new AppError("NOT_FOUND", "应用不存在");
  if (!(await isApkSection(app.type))) {
    throw new AppError("VALIDATION_FAILED", "该分区暂不支持发布版本");
  }
  if (app.packageName !== input.packageName) {
    throw new AppError(
      "PACKAGE_MISMATCH",
      `APK 包名（${input.packageName}）与应用记录的包名（${app.packageName ?? "未设置"}）不一致`,
    );
  }

  const duplicate = await prisma.release.findFirst({
    where: { appId: input.appId, versionCode: input.versionCode },
  });
  if (duplicate) {
    throw new AppError("VERSION_CONFLICT", `版本号 ${input.versionCode} 已存在`, {
      releaseId: duplicate.id,
    });
  }

  if (
    input.minSupportedVersionCode !== undefined &&
    input.minSupportedVersionCode !== null &&
    (input.minSupportedVersionCode < 1 || input.minSupportedVersionCode > input.versionCode)
  ) {
    throw new AppError(
      "VALIDATION_FAILED",
      `minSupportedVersionCode 需在 1 到 ${input.versionCode} 之间`,
    );
  }

  return prisma.release.create({
    data: {
      appId: input.appId,
      versionName: input.versionName,
      versionCode: input.versionCode,
      changelog: input.changelog?.trim() ?? "",
      filePath: input.filePath,
      fileSize: input.fileSize,
      sha256: input.sha256,
      signFingerprint: input.signFingerprint,
      minSdk: input.minSdk,
      forceUpdate: input.forceUpdate ?? false,
      minSupportedVersionCode: input.minSupportedVersionCode ?? null,
      uploadedBy: input.uploadedBy ?? null,
      status: "DRAFT",
      isCurrent: false,
    },
  });
}

/**
 * 覆盖同版本号版本：替换安装包与包信息，可选择立即发布。
 * 保留版本 ID、下载次数与首次发布时间；已归档版本不允许直接发布。
 * @param input 覆盖字段与是否发布
 * @returns 覆盖后的版本记录
 * @throws AppError 版本不存在、已归档却要求发布时抛出
 */
export async function overwriteRelease(input: OverwriteReleaseInput): Promise<Release> {
  return prisma.$transaction(async (tx) => {
    const release = await tx.release.findUnique({ where: { id: input.releaseId } });
    if (!release) throw new AppError("NOT_FOUND", "版本不存在");
    if (release.status === "ARCHIVED" && input.publish) {
      throw new AppError(
        "VALIDATION_FAILED",
        "该版本已归档，覆盖后不能直接发布，请取消「上传后立即发布」后重试",
      );
    }

    if (input.publish) {
      await tx.release.updateMany({
        where: { appId: release.appId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    const updated = await tx.release.update({
      where: { id: release.id },
      data: {
        versionName: input.versionName,
        filePath: input.filePath,
        fileSize: input.fileSize,
        sha256: input.sha256,
        signFingerprint: input.signFingerprint,
        minSdk: input.minSdk,
        // 未填写更新日志时保留原日志，避免覆盖操作清空说明
        changelog: input.changelog?.trim() ? input.changelog.trim() : release.changelog,
        uploadedBy: input.uploadedBy ?? release.uploadedBy,
        ...(input.forceUpdate === undefined ? {} : { forceUpdate: input.forceUpdate }),
        ...(input.minSupportedVersionCode === undefined
          ? {}
          : { minSupportedVersionCode: input.minSupportedVersionCode }),
        ...(input.publish
          ? {
              status: "PUBLISHED",
              isCurrent: true,
              publishedAt: release.publishedAt ?? new Date(),
            }
          : {}),
      },
    });

    await tx.app.update({ where: { id: release.appId }, data: { updatedAt: new Date() } });
    return updated;
  });
}

/**
 * 更新版本的更新日志、强制更新标记与最低支持版本号。
 * 不改变安装包、状态与当前版本标记；字段缺省表示保持原值。
 * @param id 版本 ID
 * @param input 待更新字段
 * @returns 更新后的版本记录
 * @throws AppError 版本不存在、更新日志超长或最低支持版本号越界时抛出
 */
export async function updateReleaseMeta(
  id: string,
  input: UpdateReleaseMetaInput,
): Promise<Release> {
  const release = await prisma.release.findUnique({ where: { id } });
  if (!release) throw new AppError("NOT_FOUND", "版本不存在");

  const data: UpdateReleaseMetaInput = {};

  if (input.changelog !== undefined) {
    const changelog = input.changelog.trim();
    if (changelog.length > MAX_CHANGELOG_LENGTH) {
      throw new AppError("VALIDATION_FAILED", `更新日志不能超过 ${MAX_CHANGELOG_LENGTH} 字`);
    }
    data.changelog = changelog;
  }

  if (input.forceUpdate !== undefined) {
    data.forceUpdate = input.forceUpdate;
  }

  if (input.minSupportedVersionCode !== undefined) {
    const min = input.minSupportedVersionCode;
    if (min !== null) {
      if (!Number.isInteger(min) || min < 1) {
        throw new AppError("VALIDATION_FAILED", "minSupportedVersionCode 必须为正整数");
      }
      if (min > release.versionCode) {
        throw new AppError(
          "VALIDATION_FAILED",
          `minSupportedVersionCode（${min}）不能高于该版本自身版本号（${release.versionCode}）`,
        );
      }
    }
    data.minSupportedVersionCode = min;
  }

  if (input.channel !== undefined) {
    if (!RELEASE_CHANNELS.includes(input.channel)) {
      throw new AppError("VALIDATION_FAILED", "channel 仅支持 stable 或 beta");
    }
    data.channel = input.channel;
  }

  if (input.rolloutPercent !== undefined) {
    const percent = input.rolloutPercent;
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      throw new AppError("VALIDATION_FAILED", "rolloutPercent 必须为 0-100 的整数");
    }
    data.rolloutPercent = percent;
  }

  if (Object.keys(data).length === 0) {
    throw new AppError("VALIDATION_FAILED", "请至少提供一个待更新字段");
  }

  const updated = await prisma.release.update({ where: { id }, data });
  await prisma.app.update({ where: { id: release.appId }, data: { updatedAt: new Date() } });
  return updated;
}

/**
 * 发布版本并设为当前版本，同一应用的其他版本自动取消当前标记。
 * @param id 版本 ID
 * @returns 发布后的版本记录
 * @throws AppError 版本不存在或已归档时抛出
 */
export async function publish(id: string): Promise<Release> {
  return prisma.$transaction(async (tx) => {
    const release = await tx.release.findUnique({ where: { id } });
    if (!release) throw new AppError("NOT_FOUND", "版本不存在");
    if (release.status === "ARCHIVED") {
      throw new AppError("VALIDATION_FAILED", "已归档的版本不能发布");
    }

    await tx.release.updateMany({
      where: { appId: release.appId, channel: release.channel, isCurrent: true },
      data: { isCurrent: false },
    });

    const published = await tx.release.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        isCurrent: true,
        publishedAt: release.publishedAt ?? new Date(),
      },
    });

    await tx.app.update({ where: { id: release.appId }, data: { updatedAt: new Date() } });
    return published;
  });
}

/**
 * 将某个已发布版本切换为当前版本（用于回滚）。
 * @param id 版本 ID
 * @returns 更新后的版本记录
 * @throws AppError 版本不存在或未发布时抛出
 */
export async function setCurrent(id: string): Promise<Release> {
  return prisma.$transaction(async (tx) => {
    const release = await tx.release.findUnique({ where: { id } });
    if (!release) throw new AppError("NOT_FOUND", "版本不存在");
    if (release.status !== "PUBLISHED") {
      throw new AppError("VALIDATION_FAILED", "仅已发布的版本可以设为当前版本");
    }

    await tx.release.updateMany({
      where: { appId: release.appId, channel: release.channel, isCurrent: true },
      data: { isCurrent: false },
    });

    const updated = await tx.release.update({ where: { id }, data: { isCurrent: true } });
    await tx.app.update({ where: { id: release.appId }, data: { updatedAt: new Date() } });
    return updated;
  });
}

/**
 * 归档版本，归档后不可再设为当前版本，历史下载链接仍可用。
 * @param id 版本 ID
 * @returns 归档后的版本记录
 * @throws AppError 版本不存在或正在作为当前版本时抛出
 */
export async function archive(id: string): Promise<Release> {
  const release = await prisma.release.findUnique({ where: { id } });
  if (!release) throw new AppError("NOT_FOUND", "版本不存在");
  if (release.isCurrent) {
    throw new AppError("VALIDATION_FAILED", "当前版本不能归档，请先切换到其他版本");
  }

  return prisma.release.update({ where: { id }, data: { status: "ARCHIVED" } });
}

/**
 * 删除版本记录并硬删除对应的服务器文件。
 * 先删文件并确认磁盘上已不存在，再删数据库记录；文件删除失败时保留记录并报错，绝不软删除。
 * @param id 版本 ID
 * @returns 被删除版本的所属应用 ID
 * @throws AppError 版本不存在、仍是当前版本或文件无法删除时抛出
 */
export async function deleteRelease(id: string): Promise<{ appId: string; versionName: string }> {
  const release = await prisma.release.findUnique({ where: { id } });
  if (!release) throw new AppError("NOT_FOUND", "版本不存在");
  if (release.isCurrent) {
    throw new AppError("VALIDATION_FAILED", "当前版本不能删除，请先切换到其他版本");
  }

  // 仅当没有其他版本共享同一安装包时才删除文件，避免误删仍在使用的包
  const shared = await prisma.release.count({
    where: { filePath: release.filePath, id: { not: release.id } },
  });
  if (shared === 0) {
    await removeStoredFile(release.filePath);
    if (await storedFileExists(release.filePath)) {
      throw new AppError(
        "INTERNAL_ERROR",
        "安装包文件删除失败，版本记录已保留，请检查服务器存储目录权限",
      );
    }
  }

  await prisma.release.delete({ where: { id } });
  // 版本删除后清掉以它为目标的增量补丁缓存，避免占用磁盘
  await removePatchesForVersion(release.appId, release.versionCode).catch(() => undefined);
  return { appId: release.appId, versionName: release.versionName };
}

/**
 * 一键清理历史版本：按上传时间保留最新若干个版本，其余版本连同服务器文件永久删除。
 * 当前版本无论排序如何都会保留。
 * @param appId 应用 ID
 * @param keep 保留的最新版本数量，默认 10
 * @returns 删除数量、释放体积与失败明细
 */
export async function pruneReleases(
  appId: string,
  keep: number = RELEASE_KEEP_LATEST,
): Promise<PruneReleasesResult> {
  const releases = await prisma.release.findMany({
    where: { appId },
    orderBy: { createdAt: "desc" },
  });

  const keepCount = Math.max(1, Math.floor(keep));
  const keepIds = new Set(releases.slice(0, keepCount).map((release) => release.id));
  for (const release of releases) {
    if (release.isCurrent) keepIds.add(release.id);
  }

  const targets = releases.filter((release) => !keepIds.has(release.id));
  let removed = 0;
  let freedBytes = 0;
  const failed: PruneReleasesResult["failed"] = [];

  for (const release of targets) {
    try {
      await deleteRelease(release.id);
      removed += 1;
      freedBytes += release.fileSize;
    } catch (error) {
      failed.push({
        versionName: release.versionName,
        reason: error instanceof Error ? error.message : "删除失败",
      });
    }
  }

  return { removed, freedBytes, kept: releases.length - removed, failed };
}

/**
 * 清理超时未发布的草稿版本，连同服务器上的安装包文件一起删除。
 * 用于保证「上传解析但一直未发布」的数据不会长期占用服务器空间。
 * @param ttlMs 草稿保留时长，默认 24 小时
 * @returns 已清理的草稿数量
 */
export async function cleanupExpiredDrafts(ttlMs: number = DRAFT_TTL_MS): Promise<number> {
  const deadline = new Date(Date.now() - ttlMs);
  const drafts = await prisma.release.findMany({
    where: { status: "DRAFT", isCurrent: false, createdAt: { lt: deadline } },
    select: { id: true },
  });

  let removed = 0;
  for (const draft of drafts) {
    try {
      await deleteRelease(draft.id);
      removed += 1;
    } catch {
      // 文件删除失败时保留记录，等待下次清理重试
    }
  }
  return removed;
}

/**
 * 校验版本号未被占用，用于上传落盘前提前拦截重复版本。
 * @param appId 应用 ID
 * @param versionCode 版本号
 * @returns 无
 * @throws AppError 版本号已存在时抛出 VERSION_CONFLICT
 */
export async function assertVersionAvailable(appId: string, versionCode: number): Promise<void> {
  const existing = await prisma.release.findFirst({ where: { appId, versionCode } });
  if (existing) {
    throw new AppError(
      "VERSION_CONFLICT",
      `版本号 ${versionCode} 已存在，如需替换请勾选「覆盖同版本号」`,
      { releaseId: existing.id },
    );
  }
}

/**
 * 判断某个存储文件是否仍被版本记录引用。
 * @param filePath 以存储根目录为基准的相对路径
 * @returns 被引用返回 true
 */
export async function isReleaseFileReferenced(filePath: string): Promise<boolean> {
  const count = await prisma.release.count({ where: { filePath } });
  return count > 0;
}

/**
 * 按 ID 查询版本（含所属应用）。
 * @param id 版本 ID
 * @returns 版本与应用
 * @throws AppError 不存在时抛出 NOT_FOUND
 */
export async function getReleaseWithApp(id: string): Promise<Release & { app: App }> {
  const release = await prisma.release.findUnique({ where: { id }, include: { app: true } });
  if (!release) throw new AppError("NOT_FOUND", "版本不存在");
  return release;
}

/**
 * 查询某应用的全部版本（含草稿与归档），供管理后台展示与操作。
 * @param appId 应用 ID
 * @returns 版本记录数组（版本号倒序）
 */
export async function listAllReleases(appId: string): Promise<Release[]> {
  return prisma.release.findMany({
    where: { appId },
    orderBy: { versionCode: "desc" },
  });
}

/**
 * 查询某应用已发布的版本列表。
 * @param appId 应用 ID
 * @param limit 返回条数，默认 20
 * @returns 版本记录数组（版本号倒序）
 */
export async function listPublishedReleases(appId: string, limit = 20): Promise<Release[]> {
  return prisma.release.findMany({
    where: { appId, status: "PUBLISHED" },
    orderBy: { versionCode: "desc" },
    take: limit,
  });
}

/**
 * 查询某应用公开可下载的版本（已发布 + 已归档），供详情页历史版本展示。
 * @param appId 应用 ID
 * @param limit 返回条数，默认 20
 * @returns 版本记录数组（版本号倒序）
 */
export async function listDownloadableReleases(appId: string, limit = 20): Promise<Release[]> {
  return prisma.release.findMany({
    where: { appId, status: { in: ["PUBLISHED", "ARCHIVED"] } },
    orderBy: { versionCode: "desc" },
    take: limit,
  });
}

/**
 * 判断某包名是否存在可用更新。
 * 更新基准取指定通道下 versionCode 最大的已发布版本，与当前展示版本解耦，回滚不会导致客户端降级。
 * 灰度版本按设备哈希分桶，未命中的设备本次不推送更新。
 * @param packageName 应用包名
 * @param currentVersionCode 客户端已安装的版本号
 * @param origin 当前部署的站点根地址
 * @param options 通道与设备标识
 * @returns 更新检查结果
 */
export async function evaluateUpdate(
  packageName: string,
  currentVersionCode: number,
  origin?: string,
  options: { channel?: string; deviceId?: string } = {},
): Promise<UpdateCheckResult> {
  const app = await prisma.app.findFirst({
    // 私有应用同样参与更新检查（不进入前台列表），便于上传者自行分发更新
    where: { packageName, type: { in: await listApkSectionKeys() } },
  });
  if (!app) {
    return { hasUpdate: false, forceUpdate: false, reason: "NOT_FOUND", latest: null };
  }

  const channel = options.channel === "beta" ? "beta" : "stable";
  const findLatest = async (target: string) =>
    prisma.release.findFirst({
      where: { appId: app.id, status: "PUBLISHED", channel: target },
      orderBy: { versionCode: "desc" },
    });

  // beta 通道没有可用版本时回落到 stable，避免测试用户完全收不到更新
  const latest = (await findLatest(channel)) ?? (channel === "beta" ? await findLatest("stable") : null);
  if (!latest || latest.versionCode <= currentVersionCode) {
    return { hasUpdate: false, forceUpdate: false, reason: null, latest: null };
  }
  if (!isInRollout(app.id, options.deviceId, latest.rolloutPercent)) {
    return { hasUpdate: false, forceUpdate: false, reason: null, latest: null };
  }

  const forceUpdate =
    latest.forceUpdate ||
    (latest.minSupportedVersionCode !== null && currentVersionCode < latest.minSupportedVersionCode);

  return {
    hasUpdate: true,
    forceUpdate,
    reason: null,
    latest: {
      id: latest.id,
      versionName: latest.versionName,
      versionCode: latest.versionCode,
      changelog: latest.changelog,
      fileSize: latest.fileSize,
      sha256: latest.sha256,
      minSdk: latest.minSdk,
      minSupportedVersionCode: latest.minSupportedVersionCode,
      downloadUrl: signDownloadPath(latest.id, undefined, undefined, origin).url,
      publishedAt: latest.publishedAt?.toISOString() ?? null,
    },
  };
}
