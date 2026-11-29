import { z } from "zod";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { ANNOUNCEMENT_STYLES, ANNOUNCEMENT_STYLE_LABEL } from "@/lib/announcements";
import {
  createAnnouncement,
  listAnnouncementsForAdmin,
} from "@/server/services/announcement.service";
import { logAudit } from "@/server/services/audit.service";

/** 创建公告请求体 */
const createSchema = z.object({
  title: z.string().trim().min(1, "请填写公告标题").max(80),
  content: z.string().trim().max(2000).default(""),
  style: z.enum(ANNOUNCEMENT_STYLES).default("MARQUEE"),
  active: z.boolean().default(true),
});

/**
 * 管理员公告列表。
 * @returns 公告条目与开发者总数
 */
export async function GET(): Promise<Response> {
  try {
    await requireAdmin();
    const data = await listAnnouncementsForAdmin();
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 发布公告（仅管理员）。
 * @param request HTTP 请求，body 为公告字段
 * @returns 新建的公告
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();
    const body: unknown = await request.json().catch(() => null);
    const parsed = createSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "公告内容不合法", parsed.error.issues);
    }

    const item = await createAnnouncement(parsed.data);
    await logAudit(
      session.username,
      "announcement.create",
      item.title,
      `样式：${ANNOUNCEMENT_STYLE_LABEL[parsed.data.style]}`,
    );
    return Response.json(item, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
