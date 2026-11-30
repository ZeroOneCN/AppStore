import {
  ACHIEVEMENT_METRIC_INFO,
  isAchievementIcon,
  isAchievementMetric,
  type AchievementMetric,
  type AchievementUnlockDetail,
  type AdminAchievementItem,
  type DeveloperAchievementItem,
  type PendingAchievementItem,
} from "@/lib/achievements";
import { prisma } from "../db";
import { AppError } from "../infra/errors";
import { logger } from "../infra/logger";
import { getSiteSettings } from "./settings.service";

/** 开发者维度指标值 */
export interface AchievementMetrics {
  DOWNLOAD_TOTAL: number;
  INSTALL_TOTAL: number;
  APP_COUNT: number;
  PUBLISHED_APP_COUNT: number;
  SINGLE_APP_DOWNLOAD: number;
  SINGLE_APP_INSTALL: number;
}

/** 成就配置输入 */
export interface AchievementInput {
  name: string;
  description?: string;
  icon: string;
  metric: AchievementMetric;
  threshold: number;
  enabled?: boolean;
}

/**
 * 校验成就字段，返回规范化后的输入。
 * @param input 原始输入
 * @returns 规范化后的配置
 * @throws AppError 字段不合法时抛出 VALIDATION_FAILED
 */
function normalizeInput(input: AchievementInput): AchievementInput {
  const name = input.name.trim();
  if (!name) throw new AppError("VALIDATION_FAILED", "成就名称不能为空");
  if (name.length > 20) throw new AppError("VALIDATION_FAILED", "成就名称不能超过 20 个字符");
  const description = input.description?.trim() ?? "";
  if (description.length > 100) {
    throw new AppError("VALIDATION_FAILED", "成就说明不能超过 100 个字符");
  }
  if (!isAchievementMetric(input.metric)) {
    throw new AppError("VALIDATION_FAILED", "成就指标不合法");
  }
  if (!Number.isInteger(input.threshold) || input.threshold < 1) {
    throw new AppError("VALIDATION_FAILED", "达成阈值需为正整数");
  }
  const icon = isAchievementIcon(input.icon) ? input.icon : "trophy";
  return { ...input, name, description, icon };
}

/**
 * 将数据库记录转换为管理员条目。
 * @param row 成就记录
 * @param unlockCount 解锁人数
 * @returns 管理员条目
 */
function toAdminItem(
  row: {
    id: string;
    name: string;
    description: string;
    icon: string;
    metric: string;
    threshold: number;
    enabled: boolean;
    sortOrder: number;
  },
  unlockCount: number,
): AdminAchievementItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    icon: isAchievementIcon(row.icon) ? row.icon : "trophy",
    metric: isAchievementMetric(row.metric) ? row.metric : "DOWNLOAD_TOTAL",
    threshold: row.threshold,
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    unlockCount,
  };
}

/**
 * 计算开发者名下应用的核心指标。
 * 安装量取自安装上报事件（含首次安装与更新），与统计页口径一致；
 * 下载量取「应用累计下载计数」与「下载事件数」的较大值，
 * 避免事件被定期清理或计数缺失时，开发者统计页已达标却判定不到成就。
 * @param developerId 开发者 ID
 * @returns 各指标当前值
 */
export async function computeDeveloperMetrics(developerId: string): Promise<AchievementMetrics> {
  const apps = await prisma.app.findMany({
    where: { developerId },
    select: {
      id: true,
      downloadCount: true,
      releases: { where: { isCurrent: true }, select: { id: true } },
    },
  });

  const appIds = apps.map((app) => app.id);
  const [installCounts, downloadCounts] =
    appIds.length === 0
      ? [[], []]
      : await Promise.all([
          prisma.analyticsEvent.groupBy({
            by: ["appId"],
            where: { type: "install", appId: { in: appIds } },
            _count: { _all: true },
          }),
          prisma.analyticsEvent.groupBy({
            by: ["appId"],
            where: { type: "download", appId: { in: appIds } },
            _count: { _all: true },
          }),
        ]);
  const installMap = new Map(
    installCounts.map((item) => [item.appId ?? "", item._count._all]),
  );
  const downloadEventMap = new Map(
    downloadCounts.map((item) => [item.appId ?? "", item._count._all]),
  );

  const installsByApp = apps.map((app) => installMap.get(app.id) ?? 0);
  const downloadsByApp = apps.map((app) =>
    Math.max(app.downloadCount, downloadEventMap.get(app.id) ?? 0),
  );
  return {
    DOWNLOAD_TOTAL: downloadsByApp.reduce((sum, value) => sum + value, 0),
    INSTALL_TOTAL: installsByApp.reduce((sum, value) => sum + value, 0),
    APP_COUNT: apps.length,
    PUBLISHED_APP_COUNT: apps.filter((app) => app.releases.length > 0).length,
    SINGLE_APP_DOWNLOAD: downloadsByApp.reduce((max, value) => Math.max(max, value), 0),
    SINGLE_APP_INSTALL: installsByApp.reduce((max, value) => Math.max(max, value), 0),
  };
}

/**
 * 查询全部成就及解锁人数，供管理员配置页使用。
 * @returns 成就列表
 */
export async function listAchievementsForAdmin(): Promise<AdminAchievementItem[]> {
  const [rows, counts] = await Promise.all([
    prisma.achievement.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.developerAchievement.groupBy({ by: ["achievementId"], _count: { _all: true } }),
  ]);
  const countMap = new Map(counts.map((item) => [item.achievementId, item._count._all]));
  return rows.map((row) => toAdminItem(row, countMap.get(row.id) ?? 0));
}

/**
 * 新建成就，默认排在末尾。
 * @param input 成就配置
 * @returns 新建的成就
 */
export async function createAchievement(input: AchievementInput): Promise<AdminAchievementItem> {
  const data = normalizeInput(input);
  const max = await prisma.achievement.aggregate({ _max: { sortOrder: true } });
  const row = await prisma.achievement.create({
    data: {
      name: data.name,
      description: data.description ?? "",
      icon: data.icon,
      metric: data.metric,
      threshold: data.threshold,
      enabled: data.enabled ?? true,
      sortOrder: (max._max.sortOrder ?? -1) + 1,
    },
  });
  // 新建后立即补判一次，历史数据已达标但不曾登录后台的开发者也能拿到成就
  await reconcileAchievements().catch((error: unknown) => {
    logger.warn("新建成就后补判失败", {
      achievementId: row.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return { developers: 0, granted: 0 };
  });
  const unlockCount = await prisma.developerAchievement.count({ where: { achievementId: row.id } });
  return toAdminItem(row, unlockCount);
}

/**
 * 更新成就配置；已解锁记录不受阈值变化影响。
 * @param id 成就 ID
 * @param input 待更新字段
 * @returns 更新后的成就
 * @throws AppError 成就不存在或字段不合法时抛出
 */
export async function updateAchievement(
  id: string,
  input: Partial<AchievementInput>,
): Promise<AdminAchievementItem> {
  const current = await prisma.achievement.findUnique({ where: { id } });
  if (!current) throw new AppError("NOT_FOUND", "成就不存在");

  const merged = normalizeInput({
    name: input.name ?? current.name,
    description: input.description ?? current.description,
    icon: input.icon ?? current.icon,
    metric: (input.metric ?? current.metric) as AchievementMetric,
    threshold: input.threshold ?? current.threshold,
    enabled: input.enabled ?? current.enabled,
  });

  const row = await prisma.achievement.update({
    where: { id },
    data: {
      name: merged.name,
      description: merged.description ?? "",
      icon: merged.icon,
      metric: merged.metric,
      threshold: merged.threshold,
      enabled: merged.enabled,
    },
  });
  // 指标或阈值调整后重新判定，保证新阈值下已达标的开发者立即补发
  await reconcileAchievements().catch((error: unknown) => {
    logger.warn("更新成就后补判失败", {
      achievementId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return { developers: 0, granted: 0 };
  });
  const unlockCount = await prisma.developerAchievement.count({ where: { achievementId: id } });
  return toAdminItem(row, unlockCount);
}

/**
 * 删除成就及其解锁记录。
 * @param id 成就 ID
 * @returns 被删除的成就名称
 * @throws AppError 成就不存在时抛出 NOT_FOUND
 */
export async function deleteAchievement(id: string): Promise<{ name: string }> {
  const current = await prisma.achievement.findUnique({ where: { id }, select: { name: true } });
  if (!current) throw new AppError("NOT_FOUND", "成就不存在");
  await prisma.achievement.delete({ where: { id } });
  return current;
}

/**
 * 查询单个成就的解锁明细。
 * @param id 成就 ID
 * @returns 解锁开发者列表
 * @throws AppError 成就不存在时抛出 NOT_FOUND
 */
export async function getAchievementUnlockDetail(id: string): Promise<AchievementUnlockDetail> {
  const achievement = await prisma.achievement.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!achievement) throw new AppError("NOT_FOUND", "成就不存在");

  const unlocks = await prisma.developerAchievement.findMany({
    where: { achievementId: id },
    orderBy: { unlockedAt: "desc" },
    include: {
      developer: { select: { id: true, username: true, displayName: true } },
    },
  });

  return {
    id: achievement.id,
    name: achievement.name,
    unlockedCount: unlocks.length,
    developers: unlocks.map((item) => ({
      id: item.developer.id,
      username: item.developer.username,
      displayName: item.developer.displayName,
      unlockedAt: item.unlockedAt.toISOString(),
      manual: item.source === "MANUAL",
    })),
  };
}

/**
 * 管理员手动给开发者发放成就，发放后会在对方下次访问时弹窗。
 * @param achievementId 成就 ID
 * @param developerId 开发者 ID
 * @returns 无
 * @throws AppError 成就/开发者不存在、账号停用或已解锁时抛出
 */
export async function grantAchievement(
  achievementId: string,
  developerId: string,
): Promise<void> {
  const [achievement, developer, exists] = await Promise.all([
    prisma.achievement.findUnique({ where: { id: achievementId } }),
    prisma.developer.findUnique({ where: { id: developerId }, select: { id: true, status: true } }),
    prisma.developerAchievement.findUnique({
      where: { achievementId_developerId: { achievementId, developerId } },
      select: { id: true },
    }),
  ]);
  if (!achievement) throw new AppError("NOT_FOUND", "成就不存在");
  if (!developer) throw new AppError("VALIDATION_FAILED", "开发者不存在");
  if (developer.status !== "ACTIVE") {
    throw new AppError("VALIDATION_FAILED", "该账号已停用，无法发放成就");
  }
  if (exists) throw new AppError("VALIDATION_FAILED", "该开发者已拥有此成就");

  const metrics = await computeDeveloperMetrics(developerId);
  const metric = isAchievementMetric(achievement.metric) ? achievement.metric : "DOWNLOAD_TOTAL";
  await prisma.developerAchievement.create({
    data: {
      achievementId,
      developerId,
      progressValue: metrics[metric] ?? 0,
      source: "MANUAL",
    },
  });
}

/**
 * 收回开发者已解锁的成就。
 * 说明：若该开发者指标仍然达标，下次访问后台会被自动重新解锁。
 * @param achievementId 成就 ID
 * @param developerId 开发者 ID
 * @returns 无
 * @throws AppError 尚未解锁时抛出 NOT_FOUND
 */
export async function revokeAchievement(
  achievementId: string,
  developerId: string,
): Promise<void> {
  const removed = await prisma.developerAchievement.deleteMany({
    where: { achievementId, developerId },
  });
  if (removed.count === 0) throw new AppError("NOT_FOUND", "该开发者尚未解锁此成就");
}

/**
 * 开发者访问后台时同步成就：达标且未解锁的写入记录，并返回待弹窗通知。
 * 总开关关闭时不做任何计算与写入。
 * @param developerId 开发者 ID
 * @returns 待通知的已解锁成就
 */
export async function syncAchievements(
  developerId: string,
): Promise<PendingAchievementItem[]> {
  const settings = await getSiteSettings();
  if (!settings.achievementEnabled) return [];

  const achievements = await prisma.achievement.findMany({
    where: { enabled: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  if (achievements.length === 0) return [];

  const existing = await prisma.developerAchievement.findMany({
    where: { developerId, achievementId: { in: achievements.map((item) => item.id) } },
    select: { achievementId: true },
  });
  const unlockedIds = new Set(existing.map((item) => item.achievementId));
  const pendingDefinitions = achievements.filter((item) => !unlockedIds.has(item.id));

  if (pendingDefinitions.length > 0) {
    const metrics = await computeDeveloperMetrics(developerId);
    const reached = pendingDefinitions.filter((item) => {
      const metric = isAchievementMetric(item.metric) ? item.metric : "DOWNLOAD_TOTAL";
      return metrics[metric] >= item.threshold;
    });
    for (const item of reached) {
      const metric = isAchievementMetric(item.metric) ? item.metric : "DOWNLOAD_TOTAL";
      await prisma.developerAchievement.upsert({
        where: {
          achievementId_developerId: { achievementId: item.id, developerId },
        },
        create: {
          achievementId: item.id,
          developerId,
          progressValue: metrics[metric],
          source: "SYSTEM",
        },
        update: {},
      });
    }
  }

  return listPendingAchievements(developerId);
}

/**
 * 应用产生新下载或安装后，实时补判该应用所属开发者的成就。
 * 失败只记录日志，不影响下载与上报本身。
 * @param appId 应用 ID
 * @returns 无
 */
export async function syncAchievementsForApp(appId: string): Promise<void> {
  const app = await prisma.app.findUnique({
    where: { id: appId },
    select: { developerId: true },
  });
  if (!app?.developerId) return;
  try {
    await syncAchievements(app.developerId);
  } catch (error) {
    logger.warn("成就实时判定失败", {
      appId,
      developerId: app.developerId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 对全部启用中的开发者重新判定一次成就，用于补齐「数据已达标但未发放」的历史记录。
 * 已在成就创建、修改后自动调用，管理员也可在成就管理页手动触发。
 * @returns 参与判定的开发者数量与新发放的成就数量
 */
export async function reconcileAchievements(): Promise<{ developers: number; granted: number }> {
  const settings = await getSiteSettings();
  if (!settings.achievementEnabled) return { developers: 0, granted: 0 };

  const developers = await prisma.developer.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });
  if (developers.length === 0) return { developers: 0, granted: 0 };

  const before = await prisma.developerAchievement.count();
  for (const developer of developers) {
    await syncAchievements(developer.id).catch((error: unknown) => {
      logger.warn("成就补判失败", {
        developerId: developer.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    });
  }
  const after = await prisma.developerAchievement.count();
  return { developers: developers.length, granted: Math.max(0, after - before) };
}

/**
 * 查询开发者尚未弹出的已解锁成就。
 * @param developerId 开发者 ID
 * @returns 待通知列表
 */
export async function listPendingAchievements(
  developerId: string,
): Promise<PendingAchievementItem[]> {
  const rows = await prisma.developerAchievement.findMany({
    where: { developerId, notifiedAt: null, achievement: { enabled: true } },
    orderBy: { unlockedAt: "asc" },
    include: {
      achievement: {
        select: { id: true, name: true, description: true, icon: true, threshold: true },
      },
    },
  });
  return rows.map((row) => ({
    id: row.achievement.id,
    name: row.achievement.name,
    description: row.achievement.description,
    icon: isAchievementIcon(row.achievement.icon) ? row.achievement.icon : "trophy",
    threshold: row.achievement.threshold,
    unlockedAt: row.unlockedAt.toISOString(),
  }));
}

/**
 * 批量标记成就通知已弹出，重复调用不会覆盖首次时间。
 * @param developerId 开发者 ID
 * @param achievementIds 成就 ID 数组
 * @returns 标记数量
 */
export async function markAchievementsSeen(
  developerId: string,
  achievementIds: string[],
): Promise<number> {
  const ids = [...new Set(achievementIds)].slice(0, 50);
  if (ids.length === 0) return 0;
  const result = await prisma.developerAchievement.updateMany({
    where: { developerId, achievementId: { in: ids }, notifiedAt: null },
    data: { notifiedAt: new Date() },
  });
  return result.count;
}

/**
 * 查询开发者成就墙：展示指标进度与已解锁状态。
 * 总开关关闭时返回 enabled=false。
 * @param developerId 开发者 ID
 * @returns 开关状态与成就列表
 */
export async function listAchievementsForDeveloper(developerId: string): Promise<{
  enabled: boolean;
  items: DeveloperAchievementItem[];
}> {
  const settings = await getSiteSettings();
  if (!settings.achievementEnabled) return { enabled: false, items: [] };

  const rows = await prisma.achievement.findMany({
    where: { enabled: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  if (rows.length === 0) return { enabled: true, items: [] };

  const [metrics, unlocks] = await Promise.all([
    computeDeveloperMetrics(developerId),
    prisma.developerAchievement.findMany({
      where: { developerId, achievementId: { in: rows.map((item) => item.id) } },
      select: { achievementId: true, unlockedAt: true },
    }),
  ]);
  const unlockMap = new Map(unlocks.map((item) => [item.achievementId, item.unlockedAt]));

  return {
    enabled: true,
    items: rows.map((row) => {
      const metric = isAchievementMetric(row.metric) ? row.metric : "DOWNLOAD_TOTAL";
      const unlockedAt = unlockMap.get(row.id);
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        icon: isAchievementIcon(row.icon) ? row.icon : "trophy",
        metric,
        metricLabel: ACHIEVEMENT_METRIC_INFO[metric].label,
        threshold: row.threshold,
        progressValue: metrics[metric] ?? 0,
        unlocked: Boolean(unlockedAt),
        unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
      };
    }),
  };
}
