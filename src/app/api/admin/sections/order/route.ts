import { sectionOrderSchema } from "@/server/http/section-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { reorderSections } from "@/server/services/section.service";

/**
 * 按提交顺序重排全部分区，单事务写入。
 * @param request HTTP 请求，body 为有序分区 ID 数组
 * @returns 重排后的分区列表
 */
export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();

    const body: unknown = await request.json().catch(() => null);
    const parsed = sectionOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "排序参数不合法", parsed.error.issues);
    }

    const items = await reorderSections(parsed.data.ids);
    await logAudit(session.username, "section.reorder", "分区管理", `${items.length} 个分区`);
    return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
