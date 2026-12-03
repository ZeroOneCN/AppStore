import { clientIpFromRequest } from "@/server/services/analytics.service";
import { normalizeShortText } from "@/server/http/analytics-schema";
import { normalizeDeviceMac } from "@/server/services/device-identity";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { MAX_SCAN_APPS, recordDeviceApps, type ScannedApp } from "@/server/services/device-version.service";

/**
 * 设备版本上报：客户端启动扫描本机已安装的仓库应用后批量上报，
 * 服务端据此判断每个历史版本当前还有多少设备在用。
 * 请求体：{ deviceId, apps: [{ packageName, versionCode }], deviceModel?, deviceMac?, osVersion?, channel?, client? }
 * @param request HTTP 请求
 * @returns 上报条数与匹配条数
 */
export async function POST(request: Request): Promise<Response> {
  const limit = enforceRateLimit(`devices:${clientIpFromRequest(request)}`, 60, 60_000);
  if (!limit.allowed) {
    return Response.json(
      { error: { code: "RATE_LIMITED", message: "上报过于频繁，请稍后再试" } },
      { status: 429, headers: { "retry-after": String(limit.retryAfter) } },
    );
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body || typeof body !== "object") {
    return Response.json({ error: { code: "VALIDATION_FAILED", message: "请求体必须是 JSON" } }, { status: 400 });
  }

  const data = body as {
    deviceId?: unknown;
    apps?: unknown;
    deviceModel?: unknown;
    deviceMac?: unknown;
    mac?: unknown;
    osVersion?: unknown;
    channel?: unknown;
    client?: unknown;
  };

  const deviceId = normalizeShortText(data.deviceId, 64);
  const deviceMac = normalizeDeviceMac(data.deviceMac ?? data.mac);
  if (deviceId.length < 8 && !deviceMac) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "deviceId 或 deviceMac 必填，deviceId 至少 8 个字符" } },
      { status: 400 },
    );
  }

  if (!Array.isArray(data.apps)) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "apps 必须是数组" } },
      { status: 400 },
    );
  }

  const apps: ScannedApp[] = [];
  for (const item of data.apps.slice(0, MAX_SCAN_APPS)) {
    if (!item || typeof item !== "object") continue;
    const record = item as { packageName?: unknown; versionCode?: unknown };
    const packageName = normalizeShortText(record.packageName, 128);
    const versionCode = Number(record.versionCode);
    if (!packageName || !Number.isInteger(versionCode) || versionCode <= 0) continue;
    apps.push({ packageName, versionCode });
  }

  if (apps.length === 0) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "apps 中没有任何有效的包名与版本号" } },
      { status: 400 },
    );
  }

  const result = await recordDeviceApps({
    deviceId,
    apps,
    deviceModel: normalizeShortText(data.deviceModel, 120),
    deviceMac,
    osVersion: normalizeShortText(data.osVersion, 80),
    channel: normalizeShortText(data.channel, 64),
    client: normalizeShortText(data.client, 40) || "unknown",
  });

  return Response.json({ ok: true, reported: apps.length, matched: result.matched });
}
