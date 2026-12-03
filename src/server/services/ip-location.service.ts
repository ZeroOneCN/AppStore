import { logger } from "../infra/logger";

/** 查询成功的缓存有效期：12 小时 */
const SUCCESS_TTL_MS = 12 * 60 * 60 * 1000;
/** 查询失败的缓存有效期：10 分钟，避免频繁重试外部接口 */
const FAILURE_TTL_MS = 10 * 60 * 1000;
/** 外部接口超时时间：2.5 秒，超时直接降级为不展示归属地 */
const REQUEST_TIMEOUT_MS = 2500;
/** 批量查询上限，免费接口单次最多 100 个 */
const BATCH_LIMIT = 100;

/** 归属地缓存，键为 IP */
const cache = new Map<string, { location: string; expiresAt: number }>();

/** 归属地接口返回行 */
interface IpApiRow {
  status?: string;
  country?: string;
  regionName?: string;
  city?: string;
  query?: string;
}

/**
 * 判断是否为无需查询归属地的特殊地址，并返回展示文案。
 * 内网、本机与文档保留地址直接本地标注，避免外部库返回错误的境外城市。
 * @param ip IP 地址
 * @returns 展示文案；普通公网地址返回 null
 */
function localAddressLabel(ip: string): string | null {
  const value = ip.trim();
  if (!value) return "";
  if (value === "::1" || value === "127.0.0.1" || value.toLowerCase() === "localhost") {
    return "本机";
  }
  if (
    /^10\./.test(value) ||
    /^192\.168\./.test(value) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(value) ||
    /^169\.254\./.test(value) ||
    /^f[cd][0-9a-f]{2}:/i.test(value) ||
    /^fe80:/i.test(value)
  ) {
    return "内网";
  }
  if (
    /^192\.0\.2\./.test(value) ||
    /^198\.51\.100\./.test(value) ||
    /^203\.0\.113\./.test(value) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(value) ||
    /^0\./.test(value) ||
    /^(22[4-9]|23\d|24\d|25[0-5])\./.test(value)
  ) {
    return "保留地址";
  }
  return null;
}

/**
 * 拼接归属地文案：国内展示「省 · 市」，境外补充国家。
 * @param row 接口返回行
 * @returns 归属地文本，无法解析时返回空字符串
 */
function formatLocation(row: IpApiRow): string {
  const country = (row.country ?? "").trim();
  const region = (row.regionName ?? "").trim();
  const city = (row.city ?? "").trim();
  const parts = country === "中国" ? [region, city] : [country, region, city];
  // 去掉空值与相邻重复（如「东京都 · 东京」或接口返回同名省市），避免「日本 · 东京 · 东京」
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .filter((part, index, list) => list.indexOf(part) === index)
    .join(" · ");
}

/**
 * 批量解析访问 IP 的归属地，带内存缓存与失败降级。
 * @param ips 需要解析的 IP 列表
 * @returns IP 到归属地文案的映射，查询失败的 IP 不会出现在结果中
 */
export async function lookupIpLocations(ips: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const pending: string[] = [];
  const now = Date.now();

  for (const ip of new Set(ips)) {
    const localLabel = localAddressLabel(ip);
    if (localLabel !== null) {
      if (localLabel) result.set(ip, localLabel);
      continue;
    }
    const cached = cache.get(ip);
    if (cached && cached.expiresAt > now) {
      result.set(ip, cached.location);
      continue;
    }
    pending.push(ip);
  }

  if (pending.length === 0) return result;

  try {
    const response = await fetch(
      "http://ip-api.com/batch?lang=zh-CN&fields=status,country,regionName,city,query",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending.slice(0, BATCH_LIMIT)),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        cache: "no-store",
      },
    );
    if (!response.ok) {
      throw new Error(`归属地接口返回 ${response.status}`);
    }

    const rows = (await response.json()) as IpApiRow[];
    for (const row of rows) {
      const ip = (row.query ?? "").trim();
      if (!ip) continue;
      const location = row.status === "success" ? formatLocation(row) : "";
      if (!location) {
        // 接口明确无法解析时不展示，短时缓存避免重复请求
        cache.set(ip, { location: "", expiresAt: Date.now() + FAILURE_TTL_MS });
        continue;
      }
      cache.set(ip, { location, expiresAt: Date.now() + SUCCESS_TTL_MS });
      result.set(ip, location);
    }
  } catch (error) {
    logger.warn("ip.location.lookup_failed", {
      message: error instanceof Error ? error.message : String(error),
      count: pending.length,
    });
  }

  return result;
}
