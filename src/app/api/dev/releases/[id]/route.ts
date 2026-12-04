import { assertApiKeyApp, requireDeveloperWrite } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { assertDeveloperRelease } from "@/server/services/developer.service";
import {
  deleteRelease,
  toReleaseDto,
  updateReleaseMeta,
  type UpdateReleaseMetaInput,
} from "@/server/services/release.service";

/**
 * 解析版本元信息更新请求体，拒绝未知字段类型。
 * @param payload 原始 JSON 数据
 * @returns 待更新字段
 * @throws AppError 请求体不是对象或字段类型非法时抛出
 */
function parseMetaPayload(payload: unknown): UpdateReleaseMetaInput {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("VALIDATION_FAILED", "请求体需为 JSON 对象");
  }

  const body = payload as Record<string, unknown>;
  const input: UpdateReleaseMetaInput = {};

  if (body.changelog !== undefined) {
    if (typeof body.changelog !== "string") {
      throw new AppError("VALIDATION_FAILED", "changelog 必须为字符串");
    }
    input.changelog = body.changelog;
  }

  if (body.forceUpdate !== undefined) {
    if (typeof body.forceUpdate !== "boolean") {
      throw new AppError("VALIDATION_FAILED", "forceUpdate 必须为布尔值");
    }
    input.forceUpdate = body.forceUpdate;
  }

  if (body.minSupportedVersionCode !== undefined) {
    const value = body.minSupportedVersionCode;
    if (value !== null && (typeof value !== "number" || !Number.isInteger(value))) {
      throw new AppError("VALIDATION_FAILED", "minSupportedVersionCode 必须为整数或 null");
    }
    input.minSupportedVersionCode = value as number | null;
  }

  if (body.channel !== undefined) {
    if (body.channel !== "stable" && body.channel !== "beta") {
      throw new AppError("VALIDATION_FAILED", "channel 仅支持 stable 或 beta");
    }
    input.channel = body.channel;
  }

  if (body.rolloutPercent !== undefined) {
    const percent = body.rolloutPercent;
    if (
      typeof percent !== "number" ||
      !Number.isInteger(percent) ||
      percent < 0 ||
      percent > 100
    ) {
      throw new AppError("VALIDATION_FAILED", "rolloutPercent 必须为 0-100 的整数");
    }
    input.rolloutPercent = percent;
  }

  return input;
}

/**
 * 开发者修改自己版本的更新日志、强制更新标记与最低支持版本号。
 * @param request HTTP 请求，JSON 请求体
 * @param context 路由参数，id 为版本 ID
 * @returns 更新后的版本信息
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloperWrite();
    const { id } = await context.params;

    const existing = await assertDeveloperRelease(id, session.sub);
    assertApiKeyApp(session, existing.appId);
    const payload = await request.json().catch(() => null);
    const input = parseMetaPayload(payload);
    const updated = await updateReleaseMeta(id, input);

    await logAudit(
      `dev:${session.username}`,
      "dev.release.update",
      `v${updated.versionName}`,
      `更新字段：${Object.keys(input).join("、")}`,
    );

    return Response.json(
      { release: toReleaseDto(updated) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 开发者删除自己的历史版本（当前版本由业务层拒绝）。
 * @param _request HTTP 请求
 * @param context 路由参数，id 为版本 ID
 * @returns 204 无内容
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireDeveloperWrite();
    const { id } = await context.params;

    const existing = await assertDeveloperRelease(id, session.sub);
    assertApiKeyApp(session, existing.appId);
    const removed = await deleteRelease(id);
    await logAudit(
      `dev:${session.username}`,
      "dev.release.delete",
      `v${removed.versionName}`,
      `应用 ${removed.appId}`,
    );

    return new Response(null, { status: 204 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
