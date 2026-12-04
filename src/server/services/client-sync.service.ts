import { prisma } from "../db";
import { logger } from "../infra/logger";
import { recordInstall } from "./analytics.service";
import { MAX_SCAN_APPS, recordDeviceApps, type ScannedApp } from "./device-version.service";
import { normalizeDeviceMac, resolveDeviceKey } from "./device-identity";
import { isInRollout } from "./release.service";
import { listApkSectionKeys } from "./section.service";
import { signDownloadPath } from "./signing.service";

/** 单次同步最多推导的安装事件数，避免首次上报刷出大量历史安装 */
const MAX_DERIVED_EVENTS = 20;

/** 同步请求中的本机已安装记录 */
export interface SyncInstalledApp {
  packageName: string;
  versionCode: number;
}

/** 同步结果中的单个更新项，字段与更新检查接口保持一致 */
export interface SyncUpdateItem {
  packageName: string;
  appName: string;
  slug: string | null;
  iconUrl: string | null;
  installedVersionCode: number;
  hasUpdate: boolean;
  forceUpdate: boolean;
  reason: "NOT_FOUND" | null;
  latest: {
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

/** 一站式同步结果 */
export interface ClientSyncResult {
  serverTime: string;
  /** 商店自身的更新检查结果，未传 self 时为 null */
  self: SyncUpdateItem | null;
  /** 有更新的已安装应用 */
  updates: SyncUpdateItem[];
  /** 未在仓库登记的包名，客户端可据此清理本地记录 */
  unknown: string[];
  /** 本次写入的统计数据 */
  reported: { snapshot: number; installs: number; updates: number };
}

/** 版本记录精简字段 */
interface LatestRelease {
  id: string;
  appId: string;
  versionName: string;
  versionCode: number;
  changelog: string;
  fileSize: number;
  sha256: string;
  minSdk: number | null;
  minSupportedVersionCode: number | null;
  forceUpdate: boolean;
  channel: string;
  rolloutPercent: number;
  publishedAt: Date | null;
}

/**
 * 去重并过滤非法的已安装记录。
 * @param apps 原始记录
 * @returns 合法记录，最多 MAX_SCAN_APPS 条
 */
function normalizeInstalled(apps: SyncInstalledApp[]): ScannedApp[] {
  const byPackage = new Map<string, ScannedApp>();
  for (const app of apps) {
    const packageName = typeof app.packageName === "string" ? app.packageName.trim().slice(0, 128) : "";
    const versionCode = Number(app.versionCode);
    if (!packageName || !Number.isInteger(versionCode) || versionCode <= 0) continue;
    if (!byPackage.has(packageName)) byPackage.set(packageName, { packageName, versionCode });
  }
  return [...byPackage.values()].slice(0, MAX_SCAN_APPS);
}

/**
 * 组装单个更新项，下载地址带时效签名。
 * @param app 应用精简信息与已安装版本号
 * @param latest 当前最新已发布版本，可为空
 * @param origin 站点根地址
 * @param deviceId 设备标识，用于灰度分桶
 * @returns 更新项
 */
function buildUpdateItem(
  app: {
    packageName: string;
    name: string;
    slug: string;
    iconPath: string | null;
    installedVersionCode: number;
  },
  latest: LatestRelease | undefined,
  origin?: string,
  deviceId?: string,
): SyncUpdateItem {
  const base = {
    packageName: app.packageName,
    appName: app.name,
    slug: app.slug,
    iconUrl: app.iconPath ? `/api/assets/${app.iconPath}` : null,
    installedVersionCode: app.installedVersionCode,
  };

  if (!latest || latest.versionCode <= app.installedVersionCode) {
    return { ...base, hasUpdate: false, forceUpdate: false, reason: null, latest: null };
  }
  if (!isInRollout(latest.appId, deviceId, latest.rolloutPercent)) {
    return { ...base, hasUpdate: false, forceUpdate: false, reason: null, latest: null };
  }

  const forceUpdate =
    latest.forceUpdate ||
    (latest.minSupportedVersionCode !== null &&
      app.installedVersionCode < latest.minSupportedVersionCode);

  return {
    ...base,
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

/**
 * 一站式同步：一次请求完成「写入设备版本快照 + 推导安装/更新事件 + 批量检查更新」。
 *
 * 客户端启动时把本机已安装的仓库应用与版本号一次传来，服务端据此判断哪些应用有更新，
 * 同时把快照写入设备版本表。设备此前已有快照时，版本变化会被推导成安装或更新事件，
 * 因此接入本接口后无需再单独调用安装上报与版本扫描接口。
 *
 * @param input 设备标识、商店自身版本、已安装应用与设备信息
 * @param request 原始请求，用于提取 IP 与 UA 写入统计
 * @returns 自身更新、可更新应用列表、未登记包名与写入统计
 */
export async function syncClient(
  input: {
    deviceId: string;
    self?: { packageName: string; versionCode: number } | null;
    installed: SyncInstalledApp[];
    deviceModel?: string;
    deviceMac?: string;
    osVersion?: string;
    channel?: string;
  },
  request: Request,
  origin?: string,
): Promise<ClientSyncResult> {
  // 与安装事件、设备快照共用同一套设备键规则，避免同机多 ID
  const deviceMac = normalizeDeviceMac(input.deviceMac);
  const deviceId = resolveDeviceKey(input.deviceId, deviceMac);
  const installed = normalizeInstalled(input.installed ?? []);
  const apkSections = await listApkSectionKeys();

  const selfPackage = input.self?.packageName?.trim() ?? "";
  const selfVersionCode = Number(input.self?.versionCode ?? 0);
  const selfValid = selfPackage.length >= 3 && Number.isInteger(selfVersionCode) && selfVersionCode >= 0;

  const packageNames = installed.map((item) => item.packageName);
  if (selfValid && !packageNames.includes(selfPackage)) packageNames.push(selfPackage);

  const apps = packageNames.length
    ? await prisma.app.findMany({
        where: { packageName: { in: packageNames }, type: { in: apkSections } },
        select: { id: true, name: true, slug: true, packageName: true, iconPath: true },
      })
    : [];
  const appIndex = new Map(
    apps.filter((app) => app.packageName).map((app) => [app.packageName as string, app]),
  );

  // 最新版本一次查全，避免逐包调用检查接口
  const channel = input.channel === "beta" ? "beta" : "stable";
  const appIds = apps.map((app) => app.id);
  const releases = appIds.length
    ? ((await prisma.release.findMany({
        where: {
          appId: { in: appIds },
          status: "PUBLISHED",
          // beta 客户端同时取 stable，作为 beta 为空时的回落
          channel: channel === "beta" ? { in: ["stable", "beta"] } : "stable",
        },
        select: {
          id: true,
          appId: true,
          versionName: true,
          versionCode: true,
          changelog: true,
          fileSize: true,
          sha256: true,
          minSdk: true,
          minSupportedVersionCode: true,
          forceUpdate: true,
          channel: true,
          rolloutPercent: true,
          publishedAt: true,
        },
      })) as LatestRelease[])
    : [];
  const latestByApp = new Map<string, LatestRelease>();
  for (const release of releases) {
    const current = latestByApp.get(release.appId);
    if (!current) {
      latestByApp.set(release.appId, release);
      continue;
    }
    // beta 客户端优先取 beta 版本，两个通道都没有更高版本时保留已有记录
    const releasePreferred = release.channel === channel;
    const currentPreferred = current.channel === channel;
    if (releasePreferred !== currentPreferred) {
      if (releasePreferred) latestByApp.set(release.appId, release);
      continue;
    }
    if (release.versionCode > current.versionCode) {
      latestByApp.set(release.appId, release);
    }
  }

  // 先读旧快照：既用于推导安装/更新事件，也用于判断设备是否首次接入
  const previous =
    appIds.length > 0
      ? await prisma.deviceAppState.findMany({
          where: { deviceId, appId: { in: appIds } },
          select: { appId: true, versionCode: true },
        })
      : [];
  const previousByApp = new Map(previous.map((item) => [item.appId, item.versionCode]));

  const updates: SyncUpdateItem[] = [];
  for (const item of installed) {
    const app = appIndex.get(item.packageName);
    if (!app) continue;
    // 商店自身单独通过 self 返回，避免重复出现在更新列表
    if (selfValid && item.packageName === selfPackage) continue;
    const result = buildUpdateItem(
      {
        packageName: item.packageName,
        name: app.name,
        slug: app.slug,
        iconPath: app.iconPath,
        installedVersionCode: item.versionCode,
      },
      latestByApp.get(app.id),
      origin,
      deviceId,
    );
    if (result.hasUpdate) updates.push(result);
  }

  const selfApp = selfValid ? appIndex.get(selfPackage) : undefined;

  // 商店自身同样计入设备版本快照，便于统计商店自身的版本覆盖
  const monitored: ScannedApp[] = [...installed];
  if (selfValid && selfApp && !monitored.some((item) => item.packageName === selfPackage)) {
    monitored.push({ packageName: selfPackage, versionCode: selfVersionCode });
  }

  const self = selfValid
    ? selfApp
      ? buildUpdateItem(
          {
            packageName: selfPackage,
            name: selfApp.name,
            slug: selfApp.slug,
            iconPath: selfApp.iconPath,
            installedVersionCode: selfVersionCode,
          },
          latestByApp.get(selfApp.id),
          origin,
          deviceId,
        )
      : {
          packageName: selfPackage,
          appName: "应用仓库",
          slug: null,
          iconUrl: null,
          installedVersionCode: selfVersionCode,
          hasUpdate: false,
          forceUpdate: false,
          reason: "NOT_FOUND" as const,
          latest: null,
        }
    : null;

  // 写入设备版本快照：与 scan 上报共用同一套 upsert 逻辑
  const snapshot = await recordDeviceApps({
    deviceId,
    apps: monitored,
    deviceModel: input.deviceModel,
    deviceMac,
    osVersion: input.osVersion,
    channel: input.channel,
    client: "appstore-client",
  });

  const unknown = installed
    .filter((item) => !appIndex.has(item.packageName))
    .filter((item) => !(selfValid && item.packageName === selfPackage))
    .map((item) => item.packageName);

  // 设备此前没有任何快照时视为首次接入，不推导事件，避免把存量安装一次性刷成新装
  let installs = 0;
  let updateEvents = 0;
  if (previous.length > 0) {
    let derived = 0;
    for (const item of monitored) {
      if (derived >= MAX_DERIVED_EVENTS) break;
      const app = appIndex.get(item.packageName);
      if (!app) continue;
      const before = previousByApp.get(app.id);
      if (before === item.versionCode) continue;

      const installType = before === undefined ? "install" : "update";
      derived += 1;
      try {
        // 服务端去重窗口内重复同步不会重复计数
        const matched = await recordInstall({
          request,
          packageName: item.packageName,
          versionCode: item.versionCode,
          installType,
          deviceModel: input.deviceModel,
          deviceMac,
          osVersion: input.osVersion,
          channel: input.channel,
          deviceId,
        });
        if (matched) {
          if (installType === "install") installs += 1;
          else updateEvents += 1;
        }
      } catch (error) {
        logger.warn("同步推导安装事件失败", {
          packageName: item.packageName,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  updates.sort((a, b) => Number(b.forceUpdate) - Number(a.forceUpdate) || a.appName.localeCompare(b.appName));

  return {
    serverTime: new Date().toISOString(),
    self,
    updates,
    unknown,
    reported: { snapshot: snapshot.matched, installs, updates: updateEvents },
  };
}
