import { prisma } from "../db";

/** 中国时区偏移（毫秒） */
const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;
/** 一天的毫秒数 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** 每日流量点 */
export interface TrafficDailyPoint {
  /** YYYY-MM-DD（北京时间） */
  date: string;
  bytes: number;
  downloads: number;
  installs: number;
  updates: number;
}

/** 应用流量排行项 */
export interface TrafficAppItem {
  appId: string;
  name: string;
  bytes: number;
  downloads: number;
  /** 占区间总流量的比例，0-1 */
  share: number;
}

/** 流量统计结果 */
export interface TrafficStats {
  days: number;
  totalBytes: number;
  downloadCount: number;
  installCount: number;
  updateCount: number;
  todayBytes: number;
  monthBytes: number;
  averageBytes: number;
  daily: TrafficDailyPoint[];
  apps: TrafficAppItem[];
}

/**
 * 取北京时间当天 00:00 对应的时刻。
 * @param date 参考时间
 * @returns 当天起始时间
 */
function startOfChinaDay(date: Date): Date {
  const shifted = date.getTime() + CHINA_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - CHINA_OFFSET_MS);
}

/**
 * 取北京时间日期键。
 * @param date 时间
 * @returns YYYY-MM-DD
 */
function chinaDateKey(date: Date): string {
  return new Date(date.getTime() + CHINA_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * 取北京时间本月 1 日 00:00 对应的时刻。
 * @param date 参考时间
 * @returns 本月起始时间
 */
function startOfChinaMonth(date: Date): Date {
  const shifted = new Date(date.getTime() + CHINA_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - CHINA_OFFSET_MS,
  );
}

/**
 * 汇总下载、安装与更新产生的网络流量。
 * 流量按安装包实际体积 × 完整下载次数统计，历史事件由迁移按版本体积回填。
 * @param days 统计天数，支持 7 / 30 / 90，默认 30
 * @returns 区间汇总、每日趋势与应用排行
 */
export async function getTrafficStats(days: number): Promise<TrafficStats> {
  const safeDays = [7, 30, 90].includes(days) ? days : 30;
  const now = new Date();
  const rangeStart = new Date(startOfChinaDay(now).getTime() - (safeDays - 1) * DAY_MS);
  const todayStart = startOfChinaDay(now);
  const monthStart = startOfChinaMonth(now);

  const [events, monthAggregate, apps] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: { type: { in: ["download", "install"] }, createdAt: { gte: rangeStart } },
      select: { type: true, installType: true, bytes: true, appId: true, createdAt: true },
    }),
    prisma.analyticsEvent.aggregate({
      where: { type: "download", createdAt: { gte: monthStart } },
      _sum: { bytes: true },
    }),
    prisma.app.findMany({ select: { id: true, name: true } }),
  ]);

  const appNameMap = new Map(apps.map((app) => [app.id, app.name]));
  const daily = new Map<string, TrafficDailyPoint>();
  for (let index = 0; index < safeDays; index += 1) {
    const date = chinaDateKey(new Date(rangeStart.getTime() + index * DAY_MS));
    daily.set(date, { date, bytes: 0, downloads: 0, installs: 0, updates: 0 });
  }

  let totalBytes = 0;
  let downloadCount = 0;
  let installCount = 0;
  let updateCount = 0;
  let todayBytes = 0;
  const appTraffic = new Map<string, { bytes: number; downloads: number }>();

  for (const event of events) {
    const point = daily.get(chinaDateKey(event.createdAt));
    if (event.type === "download") {
      const bytes = Math.max(0, event.bytes);
      totalBytes += bytes;
      downloadCount += 1;
      if (event.createdAt >= todayStart) todayBytes += bytes;
      if (event.appId) {
        const current = appTraffic.get(event.appId) ?? { bytes: 0, downloads: 0 };
        current.bytes += bytes;
        current.downloads += 1;
        appTraffic.set(event.appId, current);
      }
      if (point) {
        point.bytes += bytes;
        point.downloads += 1;
      }
    } else if (event.installType === "update") {
      updateCount += 1;
      if (point) point.updates += 1;
    } else {
      installCount += 1;
      if (point) point.installs += 1;
    }
  }

  const rankedApps = [...appTraffic.entries()]
    .map(([appId, value]) => ({
      appId,
      name: appNameMap.get(appId) ?? "未知应用",
      bytes: value.bytes,
      downloads: value.downloads,
      share: totalBytes > 0 ? value.bytes / totalBytes : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10);

  return {
    days: safeDays,
    totalBytes,
    downloadCount,
    installCount,
    updateCount,
    todayBytes,
    monthBytes: monthAggregate._sum.bytes ?? 0,
    averageBytes: downloadCount > 0 ? Math.round(totalBytes / downloadCount) : 0,
    daily: [...daily.values()],
    apps: rankedApps,
  };
}
