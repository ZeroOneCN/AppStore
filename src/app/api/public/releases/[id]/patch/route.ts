import { originFromRequest } from "@/server/http/base-url";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { getOrCreatePatch } from "@/server/services/patch.service";
import { getReleaseWithApp } from "@/server/services/release.service";
import { signPatchPath } from "@/server/services/signing.service";

/** 补丁信息接口的缓存策略：补丁按需生成，结果不允许缓存 */
const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * 查询从指定旧版本到当前版本的增量补丁信息。
 *
 * 首次请求按需生成并缓存补丁；源版本不存在、文件缺失或补丁不划算时
 * 返回 `available: false`，客户端应退化为全量下载。
 *
 * @param request HTTP 请求，`from` 为客户端已安装版本号
 * @param context 路由参数，`id` 为目标版本 ID
 * @returns 补丁信息或不可用原因
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const fromVersionCode = Number(url.searchParams.get("from"));
    if (!Number.isInteger(fromVersionCode) || fromVersionCode <= 0) {
      throw new AppError("VALIDATION_FAILED", "缺少有效的来源版本号");
    }

    const release = await getReleaseWithApp(id);
    if (release.status === "DRAFT") {
      throw new AppError("NOT_FOUND", "版本不存在或未公开");
    }

    const result = await getOrCreatePatch(release, fromVersionCode);
    if (!result.available) {
      return Response.json(
        { available: false, reason: result.reason, fromVersionCode },
        { headers: NO_STORE },
      );
    }

    const signed = signPatchPath(release.id, fromVersionCode, undefined, undefined, originFromRequest(request));
    return Response.json(
      {
        available: true,
        fromVersionCode: result.fromVersionCode,
        targetVersionCode: release.versionCode,
        size: result.size,
        sha256: result.sha256,
        sourceSha256: result.sourceSha256,
        targetSha256: result.targetSha256,
        url: signed.url,
        path: signed.path,
        expiresAt: signed.expiresAt,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
