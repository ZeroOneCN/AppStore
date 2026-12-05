import { clientIpFromRequest, recordInstall, type InstallType } from "@/server/services/analytics.service";
import { normalizeShortText } from "@/server/http/analytics-schema";
import { normalizeDeviceMac } from "@/server/services/device-identity";
import { recordDeviceApps } from "@/server/services/device-version.service";
import { enforceRateLimit } from "@/server/http/rate-limit";

/**
 * 安装上报：客户端在安装或更新完成后调用，用于统计首次安装、更新与设备信息。
 * 请求体：{ packageName, versionCode, installType, deviceModel?, deviceMac?, osVersion?, channel? }
 * @param request HTTP 请求
 * @returns 成功或应用不存在的 JSON 结果
 */
export async function POST(request: Request): Promise<Response> {
  // 同一出口 IP 可能对应大量设备（移动网络 NAT），阈值放宽避免正常上报被限流丢失
  const limit = enforceRateLimit(`install:${clientIpFromRequest(request)}`, 120, 60_000);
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
    packageName?: unknown;
    versionCode?: unknown;
    installType?: unknown;
    deviceModel?: unknown;
    osVersion?: unknown;
    channel?: unknown;
    visitorId?: unknown;
    deviceId?: unknown;
    deviceMac?: unknown;
    mac?: unknown;
  };

  const packageName = normalizeShortText(data.packageName, 128);
  const versionCode = typeof data.versionCode === "number" ? data.versionCode : Number(data.versionCode);
  const installType = data.installType as InstallType;

  if (!packageName || !Number.isInteger(versionCode) || versionCode <= 0) {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "packageName 与 versionCode 必填" } },
      { status: 400 },
    );
  }
  if (installType !== "install" && installType !== "update") {
    return Response.json(
      { error: { code: "VALIDATION_FAILED", message: "installType 只能是 install 或 update" } },
      { status: 400 },
    );
  }

  const matched = await recordInstall({
    request,
    packageName,
    versionCode,
    installType,
    deviceModel: normalizeShortText(data.deviceModel, 120),
    osVersion: normalizeShortText(data.osVersion, 80),
    channel: normalizeShortText(data.channel, 64),
    deviceId: normalizeShortText(data.deviceId ?? data.visitorId, 64),
    // 兼容 deviceMac / mac 两种写法；服务端按 ANDROID_ID > MAC > 客户端 ID 派生统一设备键
    deviceMac: normalizeDeviceMac(data.deviceMac ?? data.mac),
  });

  if (!matched) {
    return Response.json(
      { error: { code: "NOT_FOUND", message: "未找到对应应用，请确认包名是否正确" } },
      { status: 404 },
    );
  }

  // 安装完成后顺带刷新设备版本快照，老客户端无需改造也能进入版本分布统计
  const deviceId = normalizeShortText(data.deviceId ?? data.visitorId, 64);
  const deviceMac = normalizeDeviceMac(data.deviceMac ?? data.mac);
  if (deviceId || deviceMac) {
    await recordDeviceApps({
      deviceId,
      apps: [{ packageName, versionCode }],
      deviceModel: normalizeShortText(data.deviceModel, 120),
      deviceMac,
      osVersion: normalizeShortText(data.osVersion, 80),
      channel: normalizeShortText(data.channel, 64),
      client: "appstore-client",
    });
  }

  return Response.json({ ok: true });
}
