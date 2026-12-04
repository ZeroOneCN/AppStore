import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/server/infra/constants";
import { AppError, isAppError } from "@/server/infra/errors";
import { verifySessionToken, type SessionPayload } from "@/server/services/auth.service";
import {
  verifyDeveloperSessionToken,
  type DeveloperSessionPayload,
} from "@/server/services/developer-auth.service";
import {
  assertDeveloperApp,
  assertDeveloperAppWrite,
} from "@/server/services/developer.service";
import { resolveApiKey } from "@/server/services/api-key.service";
import type { App } from "@prisma/client";
import { prisma } from "@/server/db";

/** 统一会话信息：管理员与开发者共用 Cookie，仅以角色区分权限 */
export type SessionInfo =
  | { role: "admin"; sub: "admin"; username: string }
  | { role: "developer"; sub: string; username: string };

/**
 * 读取 Authorization: Bearer 头中的 API Key。
 * @returns 明文 Key，未携带或格式不符时返回 null
 */
async function bearerToken(): Promise<string | null> {
  const store = await headers();
  const raw = store.get("authorization");
  if (!raw) return null;
  const matched = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return matched?.[1]?.trim() || null;
}

/**
 * 读取当前会话（管理员优先，其次开发者），仅验签不查询账号状态。
 * 用于前台导航判断登录态等只读场景。
 * @returns 会话信息，未登录或令牌无效时返回 null
 */
export async function getSession(): Promise<SessionInfo | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const payload = await verifySessionToken(token);
    return { role: "admin", sub: "admin", username: payload.username };
  } catch {
    // 非管理员令牌，继续尝试开发者令牌
  }

  try {
    const payload = await verifyDeveloperSessionToken(token);
    // 与数据库比对会话版本，注销或改密后的旧令牌立即失效
    const developer = await prisma.developer.findUnique({
      where: { id: payload.sub },
      select: { tokenVersion: true, status: true },
    });
    if (
      !developer ||
      developer.tokenVersion !== payload.ver ||
      developer.status !== "ACTIVE"
    ) {
      return null;
    }
    return { role: "developer", sub: payload.sub, username: payload.username };
  } catch {
    return null;
  }
}

/**
 * 校验管理后台会话，未登录、令牌失效或角色不符时抛出异常。
 * 已登录但角色不符返回 403，未登录或令牌无效返回 401。
 * @returns 管理员会话载荷
 * @throws AppError 无 Cookie、令牌无效时抛出 UNAUTHORIZED；角色不符时抛出 FORBIDDEN
 */
export async function requireAdmin(): Promise<SessionPayload> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) throw new AppError("UNAUTHORIZED", "请先登录管理后台");

  try {
    return await verifySessionToken(token);
  } catch (error) {
    // 角色不符：令牌本身有效但属于开发者，返回 403 便于前端区分
    try {
      const payload = await verifyDeveloperSessionToken(token);
      const developer = await prisma.developer.findUnique({
        where: { id: payload.sub },
        select: { tokenVersion: true, status: true },
      });
      if (developer && developer.tokenVersion === payload.ver && developer.status === "ACTIVE") {
        throw new AppError("FORBIDDEN", "当前账号无管理后台权限，请使用管理员账号登录");
      }
    } catch (inner) {
      if (isAppError(inner) && inner.code === "FORBIDDEN") throw inner;
    }
    throw error;
  }
}

/**
 * 校验开发者会话：优先使用 Authorization: Bearer 中的 API Key，其次回退统一 Cookie。
 * Cookie 路径会回查账号与会话版本，停用、删除或注销后立即失效。
 * 已登录但角色不符返回 403，未登录或令牌无效返回 401。
 * @returns 开发者会话载荷
 * @throws AppError 无凭据、令牌无效时抛出 UNAUTHORIZED；角色不符或账号停用时抛出 FORBIDDEN
 */
export async function requireDeveloper(): Promise<DeveloperSessionPayload> {
  const key = await bearerToken();
  if (key) {
    const owner = await resolveApiKey(key);
    if (!owner) {
      throw new AppError("UNAUTHORIZED", "API Key 无效、已吊销或账号已停用");
    }
    return {
      sub: owner.id,
      username: owner.username,
      role: "developer",
      ver: owner.tokenVersion,
      scope: owner.scope,
      appId: owner.appId,
    };
  }

  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) throw new AppError("UNAUTHORIZED", "请先登录开发者账号");

  let payload: DeveloperSessionPayload;
  try {
    payload = await verifyDeveloperSessionToken(token);
  } catch (error) {
    // 管理员令牌访问开发者接口时返回 403，而非误导为登录失效
    try {
      await verifySessionToken(token);
      throw new AppError("FORBIDDEN", "当前账号无开发者权限，请使用开发者账号登录");
    } catch (inner) {
      if (isAppError(inner) && inner.code === "FORBIDDEN") throw inner;
    }
    throw error;
  }

  const developer = await prisma.developer.findUnique({
    where: { id: payload.sub },
    select: { id: true, username: true, status: true, tokenVersion: true },
  });
  if (!developer || developer.tokenVersion !== payload.ver) {
    throw new AppError("UNAUTHORIZED", "登录状态无效或已过期，请重新登录");
  }
  if (developer.status !== "ACTIVE") {
    throw new AppError("FORBIDDEN", "开发者账号已停用，请联系管理员");
  }
  return { sub: developer.id, username: developer.username, role: "developer", ver: payload.ver };
}

/**
 * 校验开发者写权限：在 requireDeveloper 基础上拒绝只读 API Key。
 * Cookie 会话不携带 scope，视为完整权限。
 * @returns 开发者会话载荷
 * @throws AppError 只读 Key 调用时抛出 FORBIDDEN
 */
export async function requireDeveloperWrite(): Promise<DeveloperSessionPayload> {
  const session = await requireDeveloper();
  if (session.scope === "READ") {
    throw new AppError("FORBIDDEN", "当前 API Key 为只读权限，无法执行写操作");
  }
  return session;
}

/**
 * 校验开发者登录会话，拒绝 API Key 调用。
 * 用于签发/吊销 Key 等账号安全相关接口，避免 Key 自我复制。
 * @returns 开发者会话载荷
 * @throws AppError 携带 Bearer 时抛出 FORBIDDEN，其余校验同 requireDeveloper
 */
export async function requireDeveloperSession(): Promise<DeveloperSessionPayload> {
  if (await bearerToken()) {
    throw new AppError("FORBIDDEN", "该接口仅支持登录会话，不能使用 API Key 调用");
  }
  return requireDeveloper();
}

/**
 * 校验 API Key 的应用范围：带 appId 的 Key 只能操作该应用。
 * Cookie 会话与未限定应用的 Key 不受影响。
 * @param session 开发者会话载荷
 * @param appId 本次操作的应用 ID
 * @returns 无
 * @throws AppError 越界时抛出 FORBIDDEN
 */
export function assertApiKeyApp(session: DeveloperSessionPayload, appId: string): void {
  if (session.appId && session.appId !== appId) {
    throw new AppError("FORBIDDEN", "当前 API Key 仅限指定应用，无法访问其他应用");
  }
}

/**
 * 校验开发者会话并确认应用归属。
 * @param appId 应用 ID
 * @returns 会话载荷与应用记录
 * @throws AppError 未登录或无权访问时抛出
 */
export async function requireDeveloperApp(
  appId: string,
): Promise<{ session: DeveloperSessionPayload; app: App }> {
  const session = await requireDeveloper();
  assertApiKeyApp(session, appId);
  const app = await assertDeveloperApp(appId, session.sub);
  return { session, app };
}

/**
 * 校验开发者写权限并确认应用可写（归属本人，或作为可编辑协作者）。
 * @param appId 应用 ID
 * @returns 会话载荷与应用记录
 * @throws AppError 只读 Key、无访问权、只读协作者或 Key 应用范围越界时抛出
 */
export async function requireDeveloperWriteApp(
  appId: string,
): Promise<{ session: DeveloperSessionPayload; app: App }> {
  const session = await requireDeveloperWrite();
  assertApiKeyApp(session, appId);
  const app = await assertDeveloperAppWrite(appId, session.sub);
  return { session, app };
}

/**
 * 分片上传身份：管理员与开发者共用上传接口，以 role + actor 区分归属。
 */
export interface UploadActor {
  role: "admin" | "developer";
  /** 会话归属标记：管理员为用户名，开发者为 dev:<用户名>，与现有暂存提交校验保持一致 */
  actor: string;
}

/**
 * 校验分片上传身份：优先 Cookie 会话（管理员或开发者），其次开发者 API Key。
 *
 * 上传会话按 actor 绑定，避免拿到别人的 uploadId 续传或合并；
 * 该标记必须与 /apk/stage 及 staged 提交的 actor 规则完全一致，否则提交会被判为他人会话。
 *
 * @returns 上传者身份
 * @throws AppError 未登录或凭据无效时抛出 UNAUTHORIZED
 */
export async function requireUploadActor(): Promise<UploadActor> {
  const session = await getSession();
  if (session) {
    return {
      role: session.role,
      actor: session.role === "admin" ? session.username : `dev:${session.username}`,
    };
  }

  // 浏览器 Cookie 不可用时，允许开发者用 Bearer API Key 走脚本上传
  const developer = await requireDeveloperWrite();
  return { role: "developer", actor: `dev:${developer.username}` };
}

/**
 * 提取登录限流使用的客户端标识。
 * 优先使用反向代理写入的 X-Real-IP；否则取 X-Forwarded-For 最后一跳（由最近的代理追加），
 * 避免攻击者伪造最左侧地址绕过限流。
 * @param request HTTP 请求
 * @returns 客户端标识
 */
export function clientKeyFrom(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const nearest = hops[hops.length - 1];
    if (nearest) return nearest;
  }

  return "local";
}
