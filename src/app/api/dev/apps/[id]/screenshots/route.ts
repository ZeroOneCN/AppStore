import { requireDeveloperWriteApp } from "@/server/http/session";
import { MAX_SCREENSHOT_BYTES } from "@/server/infra/constants";
import { AppError, isAppError, toErrorResponse } from "@/server/infra/errors";
import {
  appendScreenshot,
  removeScreenshotAt,
  reorderScreenshots,
} from "@/server/services/app.service";
import { logAudit } from "@/server/services/audit.service";
import { removeStoredFile, saveScreenshot } from "@/server/services/storage.service";

/**
 * 将存储相对路径列表转换为可访问地址列表。
 * @param paths 存储相对路径
 * @returns 站内资源地址
 */
function toAssetUrls(paths: string[]): string[] {
  return paths.map((path) => `/api/assets/${path}`);
}

/**
 * 解析截图排序请求体。
 * @param payload 原始 JSON 数据
 * @returns 新顺序下的原索引数组
 * @throws AppError 请求体非法时抛出
 */
function parseOrderPayload(payload: unknown): number[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("VALIDATION_FAILED", "请求体需为 JSON 对象");
  }
  const raw = (payload as Record<string, unknown>).order;
  if (!Array.isArray(raw)) {
    throw new AppError("VALIDATION_FAILED", "order 必须为截图索引数组");
  }
  return raw.map((item) => {
    if (typeof item !== "number" || !Number.isInteger(item)) {
      throw new AppError("VALIDATION_FAILED", "order 中的元素必须为整数索引");
    }
    return item;
  });
}

/**
 * 开发者重排自己应用的截图顺序。
 * @param request HTTP 请求，JSON 请求体 { order: number[] }
 * @param context 路由参数，id 为应用 ID
 * @returns 重排后的截图地址
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const { session } = await requireDeveloperWriteApp(id);

    const order = parseOrderPayload(await request.json().catch(() => null));
    const screenshots = await reorderScreenshots(id, order);
    await logAudit(
      `dev:${session.username}`,
      "dev.screenshot.reorder",
      id,
      `新顺序：${order.join(",")}`,
    );

    return Response.json(
      { screenshots: toAssetUrls(screenshots) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 开发者为自己应用追加一张截图。
 * @param request HTTP 请求，multipart 字段名为 file
 * @param context 路由参数，id 为应用 ID
 * @returns 全部截图地址
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    await requireDeveloperWriteApp(id);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "请以 file 字段上传图片");
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      throw new AppError("FILE_TOO_LARGE", "单张截图不能超过 5MB");
    }
    if (!file.type.startsWith("image/")) {
      throw new AppError("UNSUPPORTED_TYPE", "截图仅支持 PNG / JPG / WEBP");
    }

    const storedPath = await saveScreenshot(Buffer.from(await file.arrayBuffer()), id);
    const screenshots = await appendScreenshot(id, storedPath);
    return Response.json(
      { screenshots: toAssetUrls(screenshots) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isAppError(error)) {
      return toErrorResponse(new AppError("UNSUPPORTED_TYPE", "图片无法识别，请更换文件后重试"));
    }
    return toErrorResponse(error);
  }
}

/**
 * 开发者删除自己应用的一张截图。
 * @param request HTTP 请求，query 参数 index
 * @param context 路由参数，id 为应用 ID
 * @returns 剩余截图地址
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    await requireDeveloperWriteApp(id);

    const rawIndex = new URL(request.url).searchParams.get("index");
    const index = rawIndex === null ? Number.NaN : Number(rawIndex);
    if (!Number.isInteger(index) || index < 0) {
      throw new AppError("VALIDATION_FAILED", "index 必须为非负整数");
    }

    const { removed, remaining } = await removeScreenshotAt(id, index);
    await removeStoredFile(removed).catch(() => undefined);
    return Response.json(
      { screenshots: toAssetUrls(remaining) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
