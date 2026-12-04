import { prisma } from "../db";
import { logger } from "../infra/logger";
import { listApkSectionKeys } from "./section.service";
import { normalizeDeviceMac, resolveDeviceKey } from "./device-identity";

/** 单次上报允许携带的应用条数上限 */
export const MAX_SCAN_APPS = 200;

/** 建议淘汰判定：版本占比低于该百分比（%） */
const RETIRE_SHARE_THRESHOLD = 2;
/** 建议淘汰判定：版本发布超过该天数（天） */
const RETIRE_AGE_DAYS = 30;
/** 默认统计窗口（天） */
const DEFAULT_WINDOW_DAYS = 30;

/** 客户端扫描上来的单条已安装记录 */
export interface ScannedApp {
  packageName: string;
  versionCode: number;
}

/** 单个版本的使用情况 */
export interface VersionUsageRow {
  appId: string;
  appName: string;
  appSlug: string;
  versionCode: number;
  /** 仓库登记的版本号名称，未登记时回退为 versionCode 文本 */
  versionName: string;
  /** 统计窗口内使用该版本的设备数 */
  devices: number;
  /** 占该应用活跃设备的百分比，保留一位小数 */
  share: number;
  /** 是否为该应用当前线上版本 */
  isCurrent: boolean;
  /** 发布时间，未发布的版本为空 */
  publishedAt: string | null;
  /** 建议淘汰：非当前版本、占比低于 2% 且发布超过 30 天 */
  suggestRetire: boolean;
}

/** 单应用的升级覆盖情况 */
export interface AppUpgradeRow {
  appId: string;
  appName: string;
  /** 该应用统计窗口内的活跃设备数 */
  activeDevices: number;
  /** 使用当前线上版本的设备数 */
  latestDevices: number;
  /** 当前线上版本覆盖占比（%），保留一位小数 */
  latestShare: number;
}

/** 版本分布统计结果 */
export interface VersionInsights {
  days: number;
  /** 统计窗口内上报过的去重设备数 */
  activeDevices: number;
  /** 使用各应用当前线上版本的「设备 × 应用」条数 */
  latestEntries: number;
  /** 使用历史版本的「设备 × 应用」条数 */
  staleEntries: number;
  /** 按设备数倒序的版本明细 */
  rows: VersionUsageRow[];
  /** 需要推动升级的应用，按最新版本覆盖率升序 */
  apps: AppUpgradeRow[];
  hasData: boolean;
}

/** 仓库内应用的精简档案 */
interface AppBrief {
  id: string;
  name: string;
  slug: string;
}

/** 版本档案 */
interface ReleaseBrief {
  appId: string;
  versionCode: number;
  versionName: string;
  isCurrent: boolean;
  publishedAt: Date | null;
  createdAt: Date;
}

/**
 * 去重并过滤非法的扫描记录，同一包名只保留版本号较小的一条（避免上报串号）。
 * @param apps 原始扫描记录
 * @returns 合法记录
 */
function normalizeScannedApps(apps: ScannedApp[]): ScannedApp[] {
  const byPackage = new Map<string, ScannedApp>();
  for (const app of apps) {
    const packageName = typeof app.packageName === "string" ? app.packageName.trim().slice(0, 128) : "";
    const versionCode = Number(app.versionCode);
    if (!packageName || !Number.isInteger(versionCode) || versionCode <= 0) continue;
    const existing = byPackage.get(packageName);
    if (!existing || versionCode < existing.versionCode) {
      byPackage.set(packageName, { packageName, versionCode });
    }
  }
  return [...byPackage.values()].slice(0, MAX_SCAN_APPS);
}

/**
 * 写入或刷新设备上的应用版本快照。
 *
 * 客户端启动扫描后批量上报，安装上报也会单独调用一次；同一设备同一应用只保留
 * 一条记录，重复上报仅更新版本号与最近上报时间。
 *
 * @param input 设备标识、扫描记录与设备信息
 * @returns 成功匹配到仓库应用的条数
 */
export async function recordDeviceApps(input: {
  deviceId: string;
  apps: ScannedApp[];
  deviceModel?: string;
  osVersion?: string;
  client?: string;
  channel?: string;
  /** 设备硬件 MAC，可用时据此生成统一设备键并合并历史随机 ID */
  deviceMac?: string;
}): Promise<{ matched: number }> {
  const deviceMac = normalizeDeviceMac(input.deviceMac);
  const deviceId = resolveDeviceKey(input.deviceId, deviceMac);
  const apps = normalizeScannedApps(input.apps ?? []);
  if (!deviceId || apps.length === 0) return { matched: 0 };

  try {
    const apkSections = await listApkSectionKeys();
    const records = await prisma.app.findMany({
      where: {
        packageName: { in: apps.map((app) => app.packageName) },
        type: { in: apkSections },
      },
      select: { id: true, packageName: true },
    });
    const appIndex = new Map(
      records
        .filter((record) => record.packageName)
        .map((record) => [record.packageName as string, record.id]),
    );

    const deviceModel = (input.deviceModel ?? "").slice(0, 120);
    const osVersion = (input.osVersion ?? "").slice(0, 80);
    const client = (input.client ?? "unknown").slice(0, 40);
    const channel = (input.channel ?? "").slice(0, 64);
    const lastSeenAt = new Date();
    const matchedIds = [...appIndex.values()];

    // 已拿到 MAC 时清掉同一硬件地址下的旧随机 ID 记录，避免版本分布里出现重复设备
    if (deviceMac && matchedIds.length > 0) {
      await prisma.deviceAppState.deleteMany({
        where: { appId: { in: matchedIds }, deviceMac, deviceId: { not: deviceId } },
      });
    }

    const operations = apps
      .map((app) => {
        const appId = appIndex.get(app.packageName);
        if (!appId) return null;
        return prisma.deviceAppState.upsert({
          where: { appId_deviceId: { appId, deviceId } },
          create: {
            appId,
            deviceId,
            versionCode: app.versionCode,
            client,
            channel,
            deviceModel,
            deviceMac,
            osVersion,
            lastSeenAt,
          },
          update: { versionCode: app.versionCode, client, deviceModel, deviceMac, osVersion, lastSeenAt },
          select: { id: true },
        });
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (operations.length === 0) return { matched: 0 };
    await prisma.$transaction(operations);
    return { matched: operations.length };
  } catch (error) {
    // 上报失败只记日志，不阻塞客户端启动流程
    logger.warn("设备版本上报写入失败", {
      error: error instanceof Error ? error.message : String(error),
    });
    return { matched: 0 };
  }
}

/** 空的版本分布结果 */
function emptyInsights(days: number): VersionInsights {
  return {
    days,
    activeDevices: 0,
    latestEntries: 0,
    staleEntries: 0,
    rows: [],
    apps: [],
    hasData: false,
  };
}

/**
 * 统计各版本还有多少设备在用。
 *
 * 统计口径来自客户端上报的设备版本快照，窗口内最近上报过即视为活跃；
 * 传入 developerId 时统计其可访问应用（归属 + 协作）。
 *
 * @param input 统计窗口、应用与开发者过滤
 * @returns 版本分布与升级覆盖情况
 */
export async function getVersionInsights(input: {
  days?: number;
  appId?: string | null;
  developerId?: string | null;
  /** 统计口径：all 可访问（默认）/ owned 仅归属 / collaborator 仅协作 */
  scope?: "all" | "owned" | "collaborator";
  /** 版本明细返回条数，0 表示不限制 */
  rowLimit?: number;
}): Promise<VersionInsights> {
  const days =
    input.days && input.days > 0 ? Math.min(Math.round(input.days), 365) : DEFAULT_WINDOW_DAYS;
  const since = new Date(Date.now() - days * 86_400_000);
  const rowLimit = input.rowLimit ?? 8;

  let scope: AppBrief[] = [];
  if (input.appId) {
    const app = await prisma.app.findUnique({
      where: { id: input.appId },
      select: { id: true, name: true, slug: true, developerId: true },
    });
    if (!app) return emptyInsights(days);
    if (input.developerId) {
      const isOwner = app.developerId === input.developerId;
      // 口径直接排除另一类应用，避免手改 URL 绕过筛选
      if (input.scope === "owned" && !isOwner) return emptyInsights(days);
      if (input.scope === "collaborator" && isOwner) return emptyInsights(days);
      // 非归属应用还需确认协作授权
      if (!isOwner) {
        const collaborator = await prisma.appCollaborator.findUnique({
          where: { appId_developerId: { appId: app.id, developerId: input.developerId } },
          select: { id: true },
        });
        if (!collaborator) return emptyInsights(days);
      }
    }
    scope = [{ id: app.id, name: app.name, slug: app.slug }];
  } else {
    scope = await prisma.app.findMany({
      where: input.developerId
        ? input.scope === "owned"
          ? { developerId: input.developerId }
          : input.scope === "collaborator"
            ? {
                developerId: { not: input.developerId },
                collaborators: { some: { developerId: input.developerId } },
              }
            : {
                OR: [
                  { developerId: input.developerId },
                  { collaborators: { some: { developerId: input.developerId } } },
                ],
              }
        : {},
      select: { id: true, name: true, slug: true },
    });
  }
  if (scope.length === 0) return emptyInsights(days);

  const scopeIds = scope.map((app) => app.id);
  const [states, releases] = await Promise.all([
    prisma.deviceAppState.findMany({
      where: { appId: { in: scopeIds }, lastSeenAt: { gte: since } },
      select: { appId: true, deviceId: true, versionCode: true },
    }),
    prisma.release.findMany({
      where: { appId: { in: scopeIds }, status: { in: ["PUBLISHED", "ARCHIVED"] } },
      select: {
        appId: true,
        versionCode: true,
        versionName: true,
        isCurrent: true,
        publishedAt: true,
        createdAt: true,
      },
    }),
  ]);

  if (states.length === 0) return emptyInsights(days);

  const appIndex = new Map(scope.map((app) => [app.id, app]));
  const releaseIndex = new Map<string, ReleaseBrief>();
  const latestVersionByApp = new Map<string, number>();
  for (const release of releases as ReleaseBrief[]) {
    releaseIndex.set(`${release.appId}:${release.versionCode}`, release);
    if (release.isCurrent) latestVersionByApp.set(release.appId, release.versionCode);
  }
  // 没有当前标记时退回版本号最大的已发布版本
  for (const release of releases as ReleaseBrief[]) {
    const current = latestVersionByApp.get(release.appId);
    if (current === undefined || release.versionCode > current) {
      latestVersionByApp.set(release.appId, release.versionCode);
    }
  }

  const deviceSet = new Set<string>();
  const appDeviceMap = new Map<string, Set<string>>();
  const versionDeviceMap = new Map<string, Set<string>>();
  for (const state of states) {
    deviceSet.add(state.deviceId);
    const appSet = appDeviceMap.get(state.appId) ?? new Set<string>();
    appSet.add(state.deviceId);
    appDeviceMap.set(state.appId, appSet);

    const key = `${state.appId}:${state.versionCode}`;
    const versionSet = versionDeviceMap.get(key) ?? new Set<string>();
    versionSet.add(state.deviceId);
    versionDeviceMap.set(key, versionSet);
  }

  const now = Date.now();
  let latestEntries = 0;
  const rows: VersionUsageRow[] = [];
  const appRows: AppUpgradeRow[] = [];

  for (const [appId, devices] of appDeviceMap) {
    const app = appIndex.get(appId);
    if (!app) continue;
    const latestVersionCode = latestVersionByApp.get(appId);
    let latestDevices = 0;

    for (const [key, versionSet] of versionDeviceMap) {
      const [rowAppId, rawVersionCode] = key.split(":");
      if (rowAppId !== appId) continue;
      const versionCode = Number(rawVersionCode);
      const release = releaseIndex.get(key);
      const isCurrent = versionCode === latestVersionCode;
      if (isCurrent) latestDevices += versionSet.size;

      const publishedAt = release?.publishedAt ?? (release ? release.createdAt : null);
      const ageDays = publishedAt ? (now - publishedAt.getTime()) / 86_400_000 : null;
      const share = devices.size === 0 ? 0 : (versionSet.size / devices.size) * 100;
      rows.push({
        appId,
        appName: app.name,
        appSlug: app.slug,
        versionCode,
        versionName: release?.versionName ?? String(versionCode),
        devices: versionSet.size,
        share: Math.round(share * 10) / 10,
        isCurrent,
        publishedAt: publishedAt ? publishedAt.toISOString() : null,
        suggestRetire:
          !isCurrent &&
          share < RETIRE_SHARE_THRESHOLD &&
          ageDays !== null &&
          ageDays > RETIRE_AGE_DAYS,
      });
    }

    latestEntries += latestDevices;
    appRows.push({
      appId,
      appName: app.name,
      activeDevices: devices.size,
      latestDevices,
      latestShare:
        devices.size === 0 ? 0 : Math.round((latestDevices / devices.size) * 1000) / 10,
    });
  }

  const sortedRows = rows.sort((a, b) => b.devices - a.devices || b.versionCode - a.versionCode);
  const upgradeApps = appRows
    .filter((app) => app.latestShare < 100)
    .sort((a, b) => a.latestShare - b.latestShare)
    .slice(0, 5);

  return {
    days,
    activeDevices: deviceSet.size,
    latestEntries,
    staleEntries: states.length - latestEntries,
    rows: rowLimit > 0 ? sortedRows.slice(0, rowLimit) : sortedRows,
    apps: input.appId ? [] : upgradeApps,
    hasData: true,
  };
}

/**
 * 读取单个应用的各版本活跃设备数，供版本历史行展示。
 * @param appId 应用 ID
 * @param days 统计窗口天数，默认 30
 * @returns 版本号到使用情况的映射，键为 versionCode 文本
 */
export async function getAppVersionUsage(
  appId: string,
  days = DEFAULT_WINDOW_DAYS,
): Promise<Record<string, { devices: number; share: number; suggestRetire: boolean }>> {
  const insights = await getVersionInsights({ appId, days, rowLimit: 0 });
  const usage: Record<string, { devices: number; share: number; suggestRetire: boolean }> = {};
  for (const row of insights.rows) {
    usage[String(row.versionCode)] = {
      devices: row.devices,
      share: row.share,
      suggestRetire: row.suggestRetire,
    };
  }
  return usage;
}
