import { sectionUpdateSchema } from "@/server/http/section-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { deleteSection, updateSection } from "@/server/services/section.service";

/**
 * 更新分区名称、模式、启用状态或排序。
 * @param request HTTP 请求，body 为可选字段
 * @param context 路由参数
 * @returns 更新后的分区
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;

    const body: unknown = await request.json().catch(() => null);
    const parsed = sectionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "分区字段不合法", parsed.error.issues);
    }

    const section = await updateSection(id, parsed.data);
    await logAudit(
      session.username,
      "section.update",
      section.name,
      Object.keys(parsed.data).join("、") || "无",
    );
    return Response.json(section, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 删除分区；分区下仍有应用时拒绝。
 * @param _request HTTP 请求
 * @param context 路由参数
 * @returns 204 无内容
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const section = await deleteSection(id);
    await logAudit(session.username, "section.delete", section.name, `分区标识 ${section.key}`);
    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
