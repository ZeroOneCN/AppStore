import { z } from "zod";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { ANNOUNCEMENT_STYLES } from "@/lib/announcements";
import { deleteAnnouncement, updateAnnouncement } from "@/server/services/announcement.service";
import { logAudit } from "@/server/services/audit.service";

/** 更新公告请求体 */
const updateSchema = z
  .object({
    title: z.string().trim().min(1, "请填写公告标题").max(80).optional(),
    content: z.string().trim().max(2000).optional(),
    style: z.enum(ANNOUNCEMENT_STYLES).optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "没有需要更新的字段");

/**
 * 更新公告（仅管理员）。
 * @param request HTTP 请求
 * @param context 路由参数，包含公告 ID
 * @returns 更新后的公告
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const parsed = updateSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "公告内容不合法", parsed.error.issues);
    }

    const item = await updateAnnouncement(id, parsed.data);
    await logAudit(
      session.username,
      "announcement.update",
      item.title,
      parsed.data.active === undefined ? "更新公告" : parsed.data.active ? "启用公告" : "停用公告",
    );
    return Response.json(item, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 删除公告（仅管理员）。
 * @param _request HTTP 请求
 * @param context 路由参数，包含公告 ID
 * @returns 删除结果
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    await deleteAnnouncement(id);
    await logAudit(session.username, "announcement.delete", id, "删除公告");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
