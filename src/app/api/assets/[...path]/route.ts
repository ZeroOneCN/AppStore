import fs from "node:fs/promises";
import { getSession } from "@/server/http/session";
import { prisma } from "@/server/db";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { resolveStoredPath } from "@/server/infra/paths";

/** 允许对外提供的图片类型 */
const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * 图标与截图资源接口，公开应用对外可读，私有应用仅管理员与归属开发者可读。
 * @param _request HTTP 请求
 * @param context 路由参数，path 为路径片段数组
 * @returns 图片内容或 404
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  try {
    const segments = (await context.params).path;
    const isIcon =
      segments.length === 2 && segments[0] === "icons" && segments[1].endsWith(".png");
    const isScreenshot = segments.length === 3 && segments[0] === "screenshots";
    if (!isIcon && !isScreenshot) throw new AppError("NOT_FOUND", "资源不存在");

    const storedPath = segments.join("/");
    const iconName = isIcon ? segments[1].slice(0, -".png".length) : null;
    // 版本化图标（icons/{appId}-{摘要}.png）按 iconPath 精确归属；
    // 旧格式或已换图的历史 URL 去掉摘要后缀再按应用 ID 回退，保证鉴权不漏。
    const select = { visibility: true, developerId: true } as const;
    const app = isIcon
      ? (await prisma.app.findFirst({ where: { iconPath: storedPath }, select })) ??
        (await prisma.app.findUnique({
          where: { id: (iconName ?? "").replace(/-[0-9a-f]{8,16}$/i, "") },
          select,
        }))
      : await prisma.app.findUnique({ where: { id: segments[1] }, select });
    if (!app) {
      throw new AppError("NOT_FOUND", "资源不存在");
    }
    // 私有应用的资源仅管理员与归属开发者可读
    const isPublic = app.visibility === "PUBLIC";
    if (!isPublic) {
      const session = await getSession();
      const allowed =
        session?.role === "admin" ||
        (session?.role === "developer" && session.sub === app.developerId);
      if (!allowed) throw new AppError("NOT_FOUND", "资源不存在");
    }

    const extension = segments[segments.length - 1].split(".").pop()?.toLowerCase() ?? "";
    const contentType = MIME_BY_EXTENSION[extension];
    if (!contentType) throw new AppError("NOT_FOUND", "资源不存在");

    const data = await fs.readFile(resolveStoredPath(segments.join("/"))).catch(() => null);
    if (!data) throw new AppError("NOT_FOUND", "资源不存在");

    // 版本化图标内容不会变，允许浏览器/CDN 长缓存；未版本化的老图标保持 24h 上限，
    // 私有资源一律不缓存。
    const versionedIcon = isIcon && /-[0-9a-f]{8,16}$/i.test(iconName ?? "");
    const cacheControl = !isPublic
      ? "no-store"
      : versionedIcon
        ? "public, max-age=31536000, immutable"
        : "public, max-age=86400";

    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
