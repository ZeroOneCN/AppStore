import { connection } from "next/server";
import { sectionCreateSchema } from "@/server/http/section-schema";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { createSection, listSections } from "@/server/services/section.service";

/**
 * 后台分区列表，包含停用分区与各分区应用数量。
 * @returns 分区数组
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await requireAdmin();
    const items = await listSections();
    return Response.json({ total: items.length, items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 新建分区。
 * @param request HTTP 请求，body 为分区字段
 * @returns 新建的分区
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdmin();

    const body: unknown = await request.json().catch(() => null);
    const parsed = sectionCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "分区字段不合法", parsed.error.issues);
    }

    const section = await createSection(parsed.data);
    await logAudit(session.username, "section.create", section.name, `分区标识 ${section.key}`);
    return Response.json(section, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
