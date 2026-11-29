import { connection } from "next/server";
import { toErrorResponse } from "@/server/infra/errors";
import { listEnabledSections } from "@/server/services/section.service";

/**
 * 公开分区列表：仅返回启用分区，供前台筛选与表单使用。
 * @returns 分区标识、名称与模式
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    const items = (await listEnabledSections()).map((section) => ({
      key: section.key,
      name: section.name,
      mode: section.mode,
    }));
    return Response.json(
      { total: items.length, items },
      {
        headers: {
          "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
        },
      },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
