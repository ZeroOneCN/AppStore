import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { parseRange } from "@/server/http/range";
import { locatePatchFile } from "@/server/services/patch.service";
import { getReleaseWithApp } from "@/server/services/release.service";
import { incrementDownloadCounters } from "@/server/services/download-counter.service";
import { verifyPatchSignature } from "@/server/services/signing.service";

/**
 * 增量补丁下载接口：校验签名与来源版本，支持 Range 断点续传。
 * @param request HTTP 请求，含 from / exp / sig 参数
 * @param context 路由参数，`id` 为目标版本 ID
 * @returns 补丁二进制流或错误响应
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
      throw new AppError("VALIDATION_FAILED", "补丁链接参数不完整");
    }

    verifyPatchSignature(id, fromVersionCode, url.searchParams.get("exp"), url.searchParams.get("sig"));

    const release = await getReleaseWithApp(id);
    if (release.status === "DRAFT") {
      throw new AppError("NOT_FOUND", "版本不存在或未公开");
    }

    const patchPath = locatePatchFile(release.appId, fromVersionCode, release.versionCode);
    const stat = await fs.stat(patchPath).catch(() => null);
    if (!stat?.isFile()) {
      throw new AppError("NOT_FOUND", "补丁文件不存在，请重新全量下载");
    }

    const size = stat.size;
    const range = parseRange(request.headers.get("range"), size);
    const headers = new Headers({
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="patch-${fromVersionCode}-${release.versionCode}.aspatch"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    });

    if (range === "invalid") {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }

    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    headers.set("Content-Length", String(end - start + 1));
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);

    if (start === 0) {
      // 增量更新同样算一次下载；断点续传不重复计数
      incrementDownloadCounters(release.appId, release.id);
    }

    const stream = Readable.toWeb(createReadStream(patchPath, { start, end })) as ReadableStream<Uint8Array>;
    return new Response(stream, { status: range ? 206 : 200, headers });
  } catch (error) {
    return toErrorResponse(error);
  }
}
