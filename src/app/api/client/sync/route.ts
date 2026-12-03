import { connection } from "next/server";
import { originFromRequest } from "@/server/http/base-url";
import { normalizeShortText } from "@/server/http/analytics-schema";
import { normalizeDeviceMac } from "@/server/services/device-identity";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { clientIpFromRequest } from "@/server/services/analytics.service";
import { syncClient, type SyncInstalledApp } from "@/server/services/client-sync.service";

/**
 * 一站式客户端同步：一次请求完成设备版本快照写入、安装/更新事件推导与批量更新检查。
 *
 * 请求体：{
 *   deviceId,
 *   self?: { packageName, versionCode },
 *   installed: [{ packageName, versionCode }],
 *   deviceModel?, deviceMac?, osVersion?, channel?
 * }
 *
 * @param request HTTP 请求
 * @returns 自身更新、可更新应用列表、未登记包名与写入统计
 */
export async function POST(request: Request): Promise<Response> {
  await connection();

  // 一次请求覆盖整机应用，阈值按设备启动频率放宽
  const limit = enforceRateLimit(`sync:${clientIpFromRequest(request)}`, 60, 60_000);
  if (!limit.allowed) {
    return Response.json(
      { error: { code: "RATE_LIMITED", message: "同步过于频繁，请稍后再试" } },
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
    self?: unknown;
    installed?: unknown;
    deviceModel?: unknown;
    deviceMac?: unknown;
    mac?: unknown;
    osVersion?: unknown;
    channel?: unknown;
  };

  const deviceId = normalizeShortText(data.deviceId, 64);
  const deviceMac = normalizeDeviceMac(data.deviceMac ?? data.mac);
  if (deviceId.length < 8 && !deviceMac) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "deviceId 或 deviceMac 必填，deviceId 至少 8 个字符" } },
      { status: 400 },
    );
  }

  if (!Array.isArray(data.installed)) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "installed 必须是数组" } },
      { status: 400 },
    );
  }

  const installed: SyncInstalledApp[] = [];
  for (const item of data.installed) {
    if (!item || typeof item !== "object") continue;
    const record = item as { packageName?: unknown; versionCode?: unknown };
    const packageName = normalizeShortText(record.packageName, 128);
    const versionCode = Number(record.versionCode);
    if (!packageName || !Number.isInteger(versionCode) || versionCode <= 0) continue;
    installed.push({ packageName, versionCode });
  }

  let self: { packageName: string; versionCode: number } | null = null;
  if (data.self && typeof data.self === "object") {
    const record = data.self as { packageName?: unknown; versionCode?: unknown };
    const packageName = normalizeShortText(record.packageName, 128);
    const versionCode = Number(record.versionCode);
    if (packageName && Number.isInteger(versionCode) && versionCode >= 0) {
      self = { packageName, versionCode };
    }
  }

  if (installed.length === 0 && !self) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "installed 与 self 至少提供一项" } },
      { status: 400 },
    );
  }

  const result = await syncClient(
    {
      deviceId,
      self,
      installed,
      deviceModel: normalizeShortText(data.deviceModel, 120),
      deviceMac,
      osVersion: normalizeShortText(data.osVersion, 80),
      channel: normalizeShortText(data.channel, 64),
    },
    request,
    originFromRequest(request),
  );

  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
