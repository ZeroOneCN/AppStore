import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/server/infra/constants";
import { logger } from "@/server/infra/logger";
import { getSession } from "@/server/http/session";
import { revokeAdminSessions, sessionCookieOptions } from "@/server/services/auth.service";
import { revokeDeveloperSessions } from "@/server/services/developer-auth.service";

/**
 * 统一登出：先撤销服务端会话（旧令牌立即失效），再清除管理员与开发者共用的会话 Cookie。
 * @returns 成功标记
 */
export async function POST(): Promise<Response> {
  const session = await getSession();
  if (session) {
    try {
      if (session.role === "admin") {
        await revokeAdminSessions(session.username);
      } else {
        await revokeDeveloperSessions(session.sub);
      }
    } catch (error) {
      // 撤销失败不阻断登出，但需记录以便排查
      logger.error("注销会话撤销失败", {
        role: session.role,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return response;
}
