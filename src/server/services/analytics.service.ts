import { createHash } from "node:crypto";
import { prisma } from "../db";
import { logger } from "../infra/logger";
import { lookupIpLocations } from "./ip-location.service";
import { listApkSectionKeys } from "./section.service";
import { maskDeviceMac, normalizeDeviceMac, normalizeDeviceModel, normalizeOsVersion, resolveDeviceKey } from "./device-identity";

/** 统计事件类型 */
type AnalyticsEventType = "page_view" | "download" | "install";

/** 安装类型 */
export type InstallType = "install" | "update";

/** 单日/单周/单月趋势数据 */
export interface AnalyticsPoint {
  /** 桶标识：日期、周起始日期或 YYYY-MM */
  date: string;
  /** 图表展示标签 */
  label: string;
  pv: number;
  uv: number;
  downloads: number;
  installs: number;
}

/** 渠道/设备等分布项 */
export interface AnalyticsBreakdown {
  name: string;
  count: number;
  /** 补充说明，如 IP 归属地 */
  hint?: string;
}

/** 应用维度排行 */
export interface AnalyticsTopApp {
  id: string;
  name: string;
  slug: string;
  pv: number;
  downloads: number;
  installs: number;
}

/** 最近活跃设备明细，按设备唯一键聚合 */
export interface AnalyticsDevice {
  /** 展示用设备标识：掩码 MAC、ANDROID_ID 短码或旧版哈希短码 */
  identity: string;
  deviceModel: string;
  osVersion: string;
  /** 该设备产生的安装/更新上报次数 */
  installs: number;
  /** 最近一次上报时间，东八区 YYYY-MM-DD HH:mm */
  lastSeenAt: string;
}

/** 趋势粒度 */
export type AnalyticsGranularity = "day" | "week" | "month";

/** 数据概览 */
export interface AnalyticsOverview {
  days: number;
  range: { start: string; end: string };
  granularity: AnalyticsGranularity;
  totals: {
    pv: number;
    uv: number;
    downloads: number;
    installs: number;
    newInstalls: number;
    updates: number;
    uniqueDevices: number;
  };
  series: AnalyticsPoint[];
  channels: AnalyticsBreakdown[];
  devices: AnalyticsBreakdown[];
  /** 最近活跃设备明细，同型号多台设备可通过 MAC 区分 */
  deviceList: AnalyticsDevice[];
  systems: AnalyticsBreakdown[];
  /** 访问来源 IP 排行，管理员与开发者均可查看 */
  ips: AnalyticsBreakdown[];
  topApps: AnalyticsTopApp[];
  /** 开发者数据口径：归属 / 协作应用数量与本次生效口径，管理员视图为 undefined */
  appScope?: {
    owned: number;
    collaborator: number;
    applied: DeveloperAnalyticsScope;
  };
  hasData: boolean;
}

/** 开发者统计口径：all 可访问应用（默认）、owned 仅归属、collaborator 仅协作 */
export type DeveloperAnalyticsScope = "all" | "owned" | "collaborator";

/** 统计算入范围 */
export interface AnalyticsRangeInput {
  /** 预设天数：7 / 30 / 90 / 365 */
  days?: number;
  /** 自定义开始日期 YYYY-MM-DD */
  start?: string;
  /** 自定义结束日期 YYYY-MM-DD */
  end?: string;
  developerId?: string | null;
  /** 开发者统计口径，默认统计全部可访问应用 */
  scope?: DeveloperAnalyticsScope;
  /** 指定应用，仅统计该应用的数据 */
  appId?: string | null;
  /** 明细模式：分布与设备列表返回更多行，供独立明细页使用 */
  detail?: boolean;
}

/** 记录事件时的公共上下文 */
interface EventContext {
  ip: string;
  ipHash: string;
  visitorId: string;
  userAgent: string;
  channel: string;
  refererHost: string;
}

/** 趋势桶 */
interface RangeBucket {
  key: string;
  label: string;
  start: number;
  end: number;
}

/** 解析后的时间范围 */
interface ResolvedRange {
  start: Date;
  end: Date;
  days: number;
  granularity: AnalyticsGranularity;
  buckets: RangeBucket[];
}

/** 页面浏览去重窗口（毫秒） */
const PAGE_VIEW_DEDUPE_MS = 60_000;
/** 安装上报去重窗口（毫秒） */
const INSTALL_DEDUPE_MS = 5 * 60_000;
/** 有设备标识时的安装去重窗口：覆盖客户端重试，又不吞掉真正的重新安装 */
const INSTALL_DEVICE_DEDUPE_MS = 24 * 60 * 60_000;
/** 允许的预设天数 */
const PRESET_DAYS = [7, 30, 90, 365];
/** 自定义范围最长时间（天） */
const MAX_RANGE_DAYS = 731;
/** 简单去重缓存，避免刷新或重试造成重复计数 */
const dedupeCache = new Map<string, number>();

/** 常见爬虫 UA 关键字 */
const BOT_PATTERN = /bot|crawl|spider|slurp|bingpreview|headless|python-requests|curl\//i;

/** 按天格式化（东八区） */
const dayFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
/** 按月格式化（东八区） */
const monthFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
});
/** 按分钟格式化（东八区），用于设备最近上报时间 */
const minuteFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * 读取客户端 IP：优先 X-Real-IP，其次取 X-Forwarded-For 最后一跳。
 * @param request HTTP 请求
 * @returns IP 文本，最长 200 字符
 */
export function clientIpFromRequest(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 200);

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const nearest = hops[hops.length - 1];
    if (nearest) return nearest.slice(0, 200);
  }

  return "local";
}

/**
 * 生成稳定的哈希标识。
 * @param value 原始文本
 * @param length 截取长度
 * @returns 十六进制哈希
 */
function hashValue(value: string, length = 32): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

/**
 * 提取渠道标识：优先 ?from=，其次 utm_source。
 * @param url 请求地址
 * @returns 最长 64 字符的渠道名
 */
export function channelFromUrl(url: URL): string {
  const raw = url.searchParams.get("from") ?? url.searchParams.get("utm_source") ?? "";
  return raw.trim().slice(0, 64);
}

/**
 * 提取来源域名，忽略同站来源。
 * @param referer Referer 头
 * @param requestUrl 当前请求地址
 * @returns 来源域名，无法解析时为空
 */
export function refererHostFrom(referer: string | null, requestUrl: URL): string {
  if (!referer) return "";
  try {
    const host = new URL(referer).host;
    return host && host !== requestUrl.host ? host.slice(0, 120) : "";
  } catch {
    return "";
  }
}

/**
 * 构造事件公共上下文。
 * @param request HTTP 请求
 * @param channel 显式渠道
 * @param referer 显式来源地址
 * @returns 事件上下文
 */
function buildContext(request: Request, channel: string, referer: string | null): EventContext {
  const url = new URL(request.url);
  const ip = clientIpFromRequest(request);
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 400);
  const day = dayFormatter.format(new Date());

  // 渠道优先取显式值或当前地址，其次从来源页面地址中解析
  let resolvedChannel = (channel || channelFromUrl(url)).slice(0, 64);
  if (!resolvedChannel && referer) {
    try {
      resolvedChannel = channelFromUrl(new URL(referer));
    } catch {
      resolvedChannel = "";
    }
  }

  return {
    ip,
    ipHash: hashValue(ip, 32),
    visitorId: hashValue(`${ip}|${userAgent}|${day}`, 32),
    userAgent,
    channel: resolvedChannel,
    refererHost: refererHostFrom(referer, url),
  };
}

/**
 * 判断去重缓存是否仍有效。
 * @param key 去重键
 * @param windowMs 时间窗口
 * @returns 命中返回 true
 */
function isDuplicate(key: string, windowMs: number): boolean {
  const now = Date.now();
  const last = dedupeCache.get(key);
  if (last && now - last < windowMs) return true;
  dedupeCache.set(key, now);

  // 简单清理，避免长期运行后缓存无限增长
  if (dedupeCache.size > 5000) {
    for (const [entryKey, timestamp] of dedupeCache) {
      if (now - timestamp > INSTALL_DEDUPE_MS) dedupeCache.delete(entryKey);
    }
  }
  return false;
}

/**
 * 写入事件，失败仅记录日志，不影响主流程。
 * @param data 事件字段
 * @returns 无
 */
async function insertEvent(data: {
  type: AnalyticsEventType;
  appId?: string | null;
  releaseId?: string | null;
  bytes?: number;
  path?: string;
  channel?: string;
  refererHost?: string;
  ip?: string;
  ipHash?: string;
  visitorId?: string;
  userAgent?: string;
  deviceModel?: string;
  deviceMac?: string;
  osVersion?: string;
  installType?: string;
  versionCode?: number | null;
}): Promise<void> {
  try {
    await prisma.analyticsEvent.create({ data });
  } catch (error) {
    logger.warn("分析事件写入失败", {
      type: data.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 记录一次页面浏览（PV），自动跳过爬虫并按访客去重。
 * @param input 页面路径、关联应用与请求
 * @returns 无
 */
export async function recordPageView(input: {
  request: Request;
  path: string;
  appId?: string | null;
  referer?: string | null;
  channel?: string;
}): Promise<void> {
  const ctx = buildContext(input.request, input.channel ?? "", input.referer ?? null);
  if (BOT_PATTERN.test(ctx.userAgent)) return;

  const key = `pv:${ctx.visitorId}:${input.path}`;
  if (isDuplicate(key, PAGE_VIEW_DEDUPE_MS)) return;

  await insertEvent({
    type: "page_view",
    appId: input.appId ?? null,
    path: input.path.slice(0, 200),
    channel: ctx.channel,
    refererHost: ctx.refererHost,
    ip: ctx.ip,
    ipHash: ctx.ipHash,
    visitorId: ctx.visitorId,
    userAgent: ctx.userAgent,
  });
}

/**
 * 记录一次安装包下载事件。
 * @param input 应用、版本、传输字节数与请求
 * @returns 无
 */
export async function recordDownload(input: {
  request: Request;
  appId: string;
  releaseId: string;
  bytes?: number;
  referer?: string | null;
}): Promise<void> {
  const ctx = buildContext(input.request, "", input.referer ?? null);
  await insertEvent({
    type: "download",
    appId: input.appId,
    releaseId: input.releaseId,
    bytes: Math.max(0, Math.round(input.bytes ?? 0)),
    path: new URL(input.request.url).pathname.slice(0, 200),
    channel: ctx.channel,
    refererHost: ctx.refererHost,
    ip: ctx.ip,
    ipHash: ctx.ipHash,
    visitorId: ctx.visitorId,
    userAgent: ctx.userAgent,
  });
}

/**
 * 记录客户端上报的安装或更新结果。
 * @param input 包名、版本、安装类型、设备信息与请求
 * @returns 是否成功关联到应用
 */
export async function recordInstall(input: {
  request: Request;
  packageName: string;
  versionCode: number;
  installType: InstallType;
  deviceModel?: string;
  osVersion?: string;
  channel?: string;
  /** 客户端持久化的设备标识，用于精确去重与独立设备统计 */
  deviceId?: string;
  /** 设备硬件 MAC，仅作附加属性与兜底，随机或占位地址会被忽略 */
  deviceMac?: string;
}): Promise<boolean> {
  const app = await prisma.app.findFirst({
    where: { packageName: input.packageName, type: { in: await listApkSectionKeys() } },
    select: { id: true },
  });
  if (!app) return false;

  const release = await prisma.release.findFirst({
    where: { appId: app.id, versionCode: input.versionCode },
    select: { id: true },
  });

  const ctx = buildContext(input.request, input.channel ?? "", null);
  const deviceMac = normalizeDeviceMac(input.deviceMac);
  // 统一设备键规则：ANDROID_ID 派生键 > 可用 MAC > 客户端持久 ID，
  // 与同步、版本快照接口保持一致，避免同一台设备出现多个 ID
  const deviceId = resolveDeviceKey(input.deviceId, deviceMac);

  if (deviceId) {
    // 设备标识可用时按「设备 + 版本 + 类型」查库去重，跨进程与重启后依然有效，
    // 也不会因为多名用户共享出口 IP 而互相吞掉上报；同时兼容历史随机 ID 同 MAC 的记录
    const duplicate = await prisma.analyticsEvent.findFirst({
      where: {
        type: "install",
        appId: app.id,
        versionCode: input.versionCode,
        installType: input.installType,
        OR: [{ visitorId: deviceId }, ...(deviceMac ? [{ deviceMac }] : [])],
        createdAt: { gte: new Date(Date.now() - INSTALL_DEVICE_DEDUPE_MS) },
      },
      select: { id: true },
    });
    if (duplicate) return true;
  } else {
    // 老客户端没有设备标识，退回短窗口 + IP + 机型指纹的进程内去重
    const key = `install:${ctx.ipHash}:${app.id}:${input.versionCode}:${input.installType}:${(input.deviceModel ?? "").slice(0, 40)}:${(input.osVersion ?? "").slice(0, 24)}`;
    if (isDuplicate(key, INSTALL_DEDUPE_MS)) return true;
  }

  await insertEvent({
    type: "install",
    appId: app.id,
    releaseId: release?.id ?? null,
    path: "/install-report",
    channel: ctx.channel,
    ip: ctx.ip,
    ipHash: ctx.ipHash,
    visitorId: deviceId || ctx.visitorId,
    userAgent: ctx.userAgent,
    deviceModel: (input.deviceModel ?? "").slice(0, 120),
    deviceMac,
    osVersion: (input.osVersion ?? "").slice(0, 80),
    installType: input.installType,
    versionCode: input.versionCode,
  });
  return true;
}

/**
 * 解析 YYYY-MM-DD 为本地日期。
 * @param value 日期文本
 * @param endOfDay 是否取当天结束
 * @returns 日期对象，非法时返回 null
 */
function parseDate(value?: string, endOfDay = false): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}`);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

/**
 * 本地当天零点。
 * @param date 日期
 * @returns 新日期对象
 */
function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

/**
 * 按范围生成趋势桶：短区间按天、中区间按周、长区间按月。
 * @param start 开始时间
 * @param end 结束时间
 * @param granularity 粒度
 * @returns 桶列表
 */
function buildBuckets(start: Date, end: Date, granularity: AnalyticsGranularity): RangeBucket[] {
  const buckets: RangeBucket[] = [];

  if (granularity === "day") {
    const cursor = new Date(start);
    while (cursor <= end) {
      const next = new Date(cursor);
      next.setDate(next.getDate() + 1);
      buckets.push({
        key: dayFormatter.format(cursor),
        label: dayFormatter.format(cursor).slice(5).replace("-", "/"),
        start: cursor.getTime(),
        end: next.getTime() - 1,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return buckets;
  }

  if (granularity === "week") {
    let cursor = new Date(start);
    let index = 0;
    while (cursor <= end) {
      const next = new Date(cursor);
      next.setDate(next.getDate() + 7);
      buckets.push({
        key: `w${index}`,
        label: dayFormatter.format(cursor).slice(5).replace("-", "/"),
        start: cursor.getTime(),
        end: Math.min(next.getTime() - 1, end.getTime()),
      });
      cursor = next;
      index += 1;
    }
    return buckets;
  }

  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    const monthStart = new Date(cursor);
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const key = monthFormatter.format(cursor);
    buckets.push({
      key,
      label: key.replace("-", "/"),
      start: Math.max(monthStart.getTime(), start.getTime()),
      end: Math.min(next.getTime() - 1, end.getTime()),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return buckets;
}

/**
 * 计算事件所属趋势桶的键。
 * @param date 事件时间
 * @param granularity 粒度
 * @param start 统计开始时间
 * @returns 桶键
 */
function bucketKeyFor(date: Date, granularity: AnalyticsGranularity, start: Date): string {
  if (granularity === "day") return dayFormatter.format(date);
  if (granularity === "month") return monthFormatter.format(date);
  const diff = startOfDay(date).getTime() - startOfDay(start).getTime();
  return `w${Math.max(0, Math.floor(diff / (7 * 86_400_000)))}`;
}

/**
 * 解析统计时间范围，支持预设天数与自定义起止日期。
 * @param input 范围输入
 * @returns 起止时间、天数、粒度与桶
 */
function resolveRange(input: AnalyticsRangeInput): ResolvedRange {
  const rangeStart = parseDate(input.start, false);
  const rangeEnd = parseDate(input.end, true);

  let start: Date;
  let end: Date;

  if (rangeStart && rangeEnd) {
    start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
    end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
    const spanDays = Math.floor((startOfDay(end).getTime() - start.getTime()) / 86_400_000) + 1;
    if (spanDays > MAX_RANGE_DAYS) {
      start = new Date(startOfDay(end));
      start.setDate(start.getDate() - (MAX_RANGE_DAYS - 1));
    }
  } else {
    const days = input.days && PRESET_DAYS.includes(input.days) ? input.days : 30;
    end = new Date();
    start = startOfDay(new Date());
    start.setDate(start.getDate() - (days - 1));
  }

  const days = Math.floor((startOfDay(end).getTime() - startOfDay(start).getTime()) / 86_400_000) + 1;
  const granularity: AnalyticsGranularity = days <= 62 ? "day" : days <= 200 ? "week" : "month";

  return {
    start,
    end,
    days,
    granularity,
    buckets: buildBuckets(start, end, granularity),
  };
}

/** 空的概览结果 */
function emptyOverview(range: ResolvedRange, appScope?: AnalyticsOverview["appScope"]): AnalyticsOverview {
  return {
    days: range.days,
    range: { start: dayFormatter.format(range.start), end: dayFormatter.format(range.end) },
    granularity: range.granularity,
    totals: { pv: 0, uv: 0, downloads: 0, installs: 0, newInstalls: 0, updates: 0, uniqueDevices: 0 },
    series: range.buckets.map((bucket) => ({
      date: bucket.key,
      label: bucket.label,
      pv: 0,
      uv: 0,
      downloads: 0,
      installs: 0,
    })),
    channels: [],
    devices: [],
    deviceList: [],
    systems: [],
    ips: [],
    topApps: [],
    ...(appScope ? { appScope } : {}),
    hasData: false,
  };
}

/**
 * 按数量倒序取前 N 项。
 * @param map 名称到数量的映射
 * @param limit 数量上限
 * @returns 分布数组
 */
function topBreakdown(map: Map<string, number>, limit = 8): AnalyticsBreakdown[] {
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

/**
 * 查询统计概览；开发者传入 developerId 时统计其可访问应用（归属 + 协作）。
 * @param input 时间范围、开发者过滤与统计口径
 * @returns 概览数据
 */
/**
 * 设备维度聚合中间态：保存展示信息与来源 IP 哈希，
 * IP 哈希仅用于归并历史随机 ID，不对外展示。
 */
interface RawDeviceStat {
  model: string;
  os: string;
  mac: string;
  installs: number;
  lastSeen: number;
  ipHash: string;
}

/**
 * 判断设备键是否为稳定标识（ANDROID_ID 或硬件 MAC 派生）。
 * @param key 设备键
 * @returns 稳定标识返回 true
 */
function isStableDeviceKey(key: string): boolean {
  return key.startsWith("aid:") || key.startsWith("mac:");
}

/**
 * 归并历史随机 ID。
 *
 * 早期客户端没有 ANDROID_ID，卸载重装就会生成新的随机串，同一台设备因此在
 * 「最近活跃设备」里出现多行。这里只做保守合并：型号与出口 IP 哈希完全一致，
 * 且该组合下只存在一个稳定标识（`aid:` / `mac:`）时，才把旧随机串并入它；
 * 存在多个稳定标识时不合并，避免把两台同型号设备并成一台。
 *
 * 不把系统版本纳入指纹：设备升级 Android 版本后历史随机串仍应归到同一台机器。
 * 归并结果按请求实时计算，一旦同型号出现第二个稳定标识会自动停止合并，不会误伤。
 *
 * @param stats 原始设备聚合结果
 * @returns 归并后的设备聚合结果
 */
function mergeLegacyDeviceStats(stats: Map<string, RawDeviceStat>): Map<string, RawDeviceStat> {
  const stableByFingerprint = new Map<string, string[]>();
  for (const [key, stat] of stats) {
    if (!isStableDeviceKey(key)) continue;
    const fingerprint = `${stat.model}|${stat.ipHash}`;
    const keys = stableByFingerprint.get(fingerprint) ?? [];
    keys.push(key);
    stableByFingerprint.set(fingerprint, keys);
  }
  if (stableByFingerprint.size === 0) return stats;

  const merged = new Map<string, RawDeviceStat>();
  for (const [key, stat] of stats) {
    let canonical = key;
    if (!isStableDeviceKey(key)) {
      const candidates = stableByFingerprint.get(`${stat.model}|${stat.ipHash}`);
      if (candidates?.length === 1) canonical = candidates[0];
    }

    const previous = merged.get(canonical);
    if (!previous) {
      merged.set(canonical, { ...stat });
      continue;
    }
    const latest = previous.lastSeen > stat.lastSeen ? previous : stat;
    merged.set(canonical, {
      model: latest.model,
      os: latest.os,
      mac: previous.mac || stat.mac,
      installs: previous.installs + stat.installs,
      lastSeen: Math.max(previous.lastSeen, stat.lastSeen),
      ipHash: latest.ipHash,
    });
  }
  return merged;
}

export async function getAnalyticsOverview(input: AnalyticsRangeInput): Promise<AnalyticsOverview> {
  const range = resolveRange(input);
  // 概览只展示 TOP N 快照；明细页放开到 100 行，避免卡片无限变长
  const limits = input.detail
    ? { channels: 100, devices: 100, systems: 100, ips: 100, deviceList: 100, topApps: 100 }
    : { channels: 8, devices: 6, systems: 6, ips: 20, deviceList: 10, topApps: 8 };

  let appFilter: { in: string[] } | undefined;
  let apps: { id: string; name: string; slug: string }[] = [];
  let appScope: AnalyticsOverview["appScope"];
  if (input.developerId) {
    // 统计范围覆盖「可访问应用」：归属自己的 + 作为协作者被授权的
    const accessible = await prisma.app.findMany({
      where: {
        OR: [
          { developerId: input.developerId },
          { collaborators: { some: { developerId: input.developerId } } },
        ],
      },
      select: { id: true, name: true, slug: true, developerId: true },
    });
    const owned = accessible.filter((app) => app.developerId === input.developerId);
    const collaborated = accessible.filter((app) => app.developerId !== input.developerId);
    const scope = input.scope ?? "all";
    appScope = { owned: owned.length, collaborator: collaborated.length, applied: scope };

    apps = scope === "owned" ? owned : scope === "collaborator" ? collaborated : accessible;
    if (apps.length === 0) return emptyOverview(range, appScope);
    if (input.appId) {
      // 开发者只能筛选可访问的应用，非法值直接返回空数据
      if (!apps.some((app) => app.id === input.appId)) return emptyOverview(range, appScope);
      appFilter = { in: [input.appId] };
    } else {
      appFilter = { in: apps.map((app) => app.id) };
    }
  } else if (input.appId) {
    appFilter = { in: [input.appId] };
  }

  const uvSet = new Set<string>();
  const deviceSet = new Set<string>();
  const bucketVisitors = new Map<string, Set<string>>();
  const channelMap = new Map<string, number>();
  // 型号维度按「设备」去重：同一台设备装多个应用只算一台，同一型号多台设备分别计数
  const deviceModelMap = new Map<string, { devices: Set<string>; installs: number; macs: Set<string> }>();
  // 设备维度明细：用于展示同型号下的不同设备与最近上报时间
  const rawDeviceStats = new Map<string, RawDeviceStat>();
  const systemMap = new Map<string, number>();
  const ipMap = new Map<string, number>();
  const appMap = new Map<string, { pv: number; downloads: number; installs: number }>();
  const pointMap = new Map<string, AnalyticsPoint>(
    range.buckets.map((bucket) => [
      bucket.key,
      { date: bucket.key, label: bucket.label, pv: 0, uv: 0, downloads: 0, installs: 0 },
    ]),
  );

  let pv = 0;
  let downloads = 0;
  let installs = 0;
  let newInstalls = 0;
  let updates = 0;

  const events = await prisma.analyticsEvent.findMany({
    where: {
      createdAt: { gte: range.start, lte: range.end },
      ...(appFilter ? { appId: appFilter } : {}),
    },
    select: {
      type: true,
      appId: true,
      channel: true,
      refererHost: true,
      ip: true,
      ipHash: true,
      visitorId: true,
      deviceModel: true,
      deviceMac: true,
      osVersion: true,
      installType: true,
      createdAt: true,
    },
  });

  for (const event of events) {
    const bucketKey = bucketKeyFor(event.createdAt, range.granularity, range.start);
    const point = pointMap.get(bucketKey);

    if (event.type === "page_view") {
      pv += 1;
      if (point) point.pv += 1;
    } else if (event.type === "download") {
      downloads += 1;
      if (point) point.downloads += 1;
    } else if (event.type === "install") {
      installs += 1;
      if (point) point.installs += 1;
      if (event.installType === "update") updates += 1;
      else newInstalls += 1;

      // 与服务端写入时保持同一套设备键规则：ANDROID_ID > 可用 MAC > 旧随机串，
      // 避免聚合阶段和入库阶段算出不同键；旧数据无任何 ID 时退回「IP 哈希 + 机型」近似。
      const normalizedMac = normalizeDeviceMac(event.deviceMac);
      const deviceKey =
        resolveDeviceKey(event.visitorId, normalizedMac) ||
        `${event.ipHash}:${event.deviceModel || "unknown"}`;
      const deviceName = normalizeDeviceModel(event.deviceModel);
      const systemName = normalizeOsVersion(event.osVersion);

      if (deviceKey) {
        const previous = rawDeviceStats.get(deviceKey);
        const occurredAt = event.createdAt.getTime();
        rawDeviceStats.set(deviceKey, {
          model: previous && previous.lastSeen > occurredAt ? previous.model : deviceName,
          os: previous && previous.lastSeen > occurredAt ? previous.os : systemName,
          mac: normalizedMac || previous?.mac || "",
          installs: (previous?.installs ?? 0) + 1,
          lastSeen: Math.max(previous?.lastSeen ?? 0, occurredAt),
          ipHash: event.ipHash || previous?.ipHash || "",
        });
      }

      const modelStat =
        deviceModelMap.get(deviceName) ?? { devices: new Set<string>(), installs: 0, macs: new Set<string>() };
      modelStat.installs += 1;
      if (normalizedMac) modelStat.macs.add(normalizedMac);
      deviceModelMap.set(deviceName, modelStat);
      systemMap.set(systemName, (systemMap.get(systemName) ?? 0) + 1);
    }

    // 访问来源 IP：按事件累计，便于排查异常流量
    const ipName = event.ip || "未知 IP";
    ipMap.set(ipName, (ipMap.get(ipName) ?? 0) + 1);

    if (event.visitorId && (event.type === "page_view" || event.type === "download")) {
      uvSet.add(event.visitorId);
      const set = bucketVisitors.get(bucketKey) ?? new Set<string>();
      set.add(event.visitorId);
      bucketVisitors.set(bucketKey, set);
    }

    if (event.type === "page_view" || event.type === "download") {
      const channelName = event.channel || event.refererHost || "直接访问";
      channelMap.set(channelName, (channelMap.get(channelName) ?? 0) + 1);
    }

    if (event.appId) {
      const stat = appMap.get(event.appId) ?? { pv: 0, downloads: 0, installs: 0 };
      if (event.type === "page_view") stat.pv += 1;
      else if (event.type === "download") stat.downloads += 1;
      else if (event.type === "install") stat.installs += 1;
      appMap.set(event.appId, stat);
    }
  }

  // 归并历史随机 ID 后重建设备集合与型号设备数，避免同一台设备多次出现在列表里
  const deviceStats = mergeLegacyDeviceStats(rawDeviceStats);
  for (const [key, stat] of deviceStats) {
    deviceSet.add(key);
    const modelStat = deviceModelMap.get(stat.model);
    if (modelStat) modelStat.devices.add(key);
  }

  const series: AnalyticsPoint[] = [...pointMap.values()].map((point) => ({
    ...point,
    uv: bucketVisitors.get(point.date)?.size ?? 0,
  }));

  if (!input.developerId) {
    const ids = [...appMap.keys()];
    apps = ids.length
      ? await prisma.app.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, slug: true },
        })
      : [];
  }
  const appIndex = new Map(apps.map((app) => [app.id, app]));
  const topApps: AnalyticsTopApp[] = [...appMap.entries()]
    .map(([appId, stat]) => {
      const app = appIndex.get(appId);
      return app ? { id: app.id, name: app.name, slug: app.slug, ...stat } : null;
    })
    .filter((item): item is AnalyticsTopApp => item !== null)
    .sort((a, b) => b.pv + b.downloads + b.installs - (a.pv + a.downloads + a.installs))
    .slice(0, limits.topApps);

  // 访问 IP 附带归属地，查询失败时仅展示 IP，不影响统计页加载
  const ipItems = topBreakdown(ipMap, limits.ips);
  const locations = await lookupIpLocations(ipItems.map((item) => item.name));
  for (const item of ipItems) {
    const location = locations.get(item.name);
    if (location) item.hint = location;
  }

  // 型号分布按设备数排序，hint 暴露 MAC 掩码与安装次数，便于确认同一型号下有几台设备
  const devices: AnalyticsBreakdown[] = [...deviceModelMap.entries()]
    .map(([name, stat]) => {
      const hints: string[] = [];
      const macs = [...stat.macs];
      if (macs.length === 1) hints.push(`MAC ${maskDeviceMac(macs[0])}`);
      else if (macs.length > 1) hints.push(`${macs.length} 个 MAC`);
      if (stat.installs > stat.devices.size) hints.push(`${stat.installs} 次安装`);
      return { name, count: stat.devices.size, hint: hints.join(" · ") || undefined };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, limits.devices);

  const deviceList: AnalyticsDevice[] = [...deviceStats.entries()]
    .sort((a, b) => b[1].lastSeen - a[1].lastSeen)
    .slice(0, limits.deviceList)
    .map(([key, stat]) => ({
      identity: stat.mac
        ? maskDeviceMac(stat.mac)
        : key.startsWith("aid:")
          ? `ANDROID ${key.slice(4, 12)}`
          : `ID ${key.slice(0, 8)}`,
      deviceModel: stat.model,
      osVersion: stat.os,
      installs: stat.installs,
      lastSeenAt: minuteFormatter.format(new Date(stat.lastSeen)),
    }));

  return {
    days: range.days,
    range: { start: dayFormatter.format(range.start), end: dayFormatter.format(range.end) },
    granularity: range.granularity,
    totals: {
      pv,
      uv: uvSet.size,
      downloads,
      installs,
      newInstalls,
      updates,
      uniqueDevices: deviceSet.size,
    },
    series,
    channels: topBreakdown(channelMap, limits.channels),
    devices,
    deviceList,
    systems: topBreakdown(systemMap, limits.systems),
    ips: ipItems,
    topApps,
    ...(appScope ? { appScope } : {}),
    hasData: pv + downloads + installs > 0,
  };
}
