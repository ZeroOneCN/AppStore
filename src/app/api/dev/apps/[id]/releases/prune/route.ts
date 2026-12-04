import { requireDeveloperWrite } from "@/server/http/session";
import { toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { assertDeveloperAppWrite } from "@/server/services/developer.service";
import { pruneReleases } from "@/server/services/release.service";

/**
 * 开发者一键清理自己的历史版本：保留最新 10 个与当前版本，其余记录与服务器文件永久删除。
 * @param _request HTTP 请求
 * @param context 路由参数，id 为应用 ID
 * @returns 删除数量、释放体积与失败明细
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloperWrite();
    const { id } = await context.params;

    await assertDeveloperAppWrite(id, session.sub);
    const result = await pruneReleases(id);
    await logAudit(
      `dev:${session.username}`,
      "dev.release.prune",
      `应用 ${id}`,
      `清理 ${result.removed} 个旧版本，释放 ${result.freedBytes} 字节${
        result.failed.length > 0 ? `，失败 ${result.failed.length} 个` : ""
      }`,
    );

    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
