import { clientIpFromRequest, recordPageView } from "@/server/services/analytics.service";
import {
  normalizeAppId,
  normalizeReferrer,
  normalizeReportPath,
  normalizeShortText,
} from "@/server/http/analytics-schema";
import { enforceRateLimit } from "@/server/http/rate-limit";

/**
 * 页面浏览上报：由前台信标调用，记录 PV/UV 与来源渠道。
 * @param request HTTP 请求
 * @returns 204 空响应
 */
export async function POST(request: Request): Promise<Response> {
  const limit = enforceRateLimit(`pageview:${clientIpFromRequest(request)}`, 60, 60_000);
  if (!limit.allowed) {
    return new Response(null, {
      status: 429,
      headers: { "retry-after": String(limit.retryAfter) },
    });
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body || typeof body !== "object") {
    return new Response(null, { status: 400 });
  }

  const data = body as {
    path?: unknown;
    appId?: unknown;
    channel?: unknown;
    referrer?: unknown;
  };
  // 路径必须是站内地址且长度受限，避免脚本内容或超长数据入库
  const path = normalizeReportPath(data.path);
  if (!path) return new Response(null, { status: 400 });

  const referrer = normalizeReferrer(data.referrer);
  await recordPageView({
    request,
    path,
    appId: normalizeAppId(data.appId),
    channel: normalizeShortText(data.channel, 64),
    referer: referrer || normalizeReferrer(request.headers.get("referer")),
  });

  return new Response(null, { status: 204 });
}
