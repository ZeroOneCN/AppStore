import { connection } from "next/server";
import { requireDeveloper } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { listAnnouncementsForDeveloper } from "@/server/services/announcement.service";

/**
 * 当前开发者可见的公告。
 * @returns 公告条目与已读状态
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    const session = await requireDeveloper();
    const items = await listAnnouncementsForDeveloper(session.sub);
    return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
