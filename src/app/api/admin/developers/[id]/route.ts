import { z } from "zod";
import { requireAdmin } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import {
  getDeveloperById,
  setDeveloperStatus,
  updateDeveloperPermissions,
} from "@/server/services/developer.service";

/** 更新开发者请求体：状态、应用上限、私有应用开关均可单独更新 */
const updateSchema = z
  .object({
    status: z.enum(["ACTIVE", "DISABLED"]).optional(),
    maxApps: z.number().int().min(0).max(10000).optional(),
    allowPrivateApps: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.status !== undefined ||
      value.maxApps !== undefined ||
      value.allowPrivateApps !== undefined,
    { message: "至少提供一个需要更新的字段" },
  );

/**
 * 更新开发者状态或能力额度。
 * @param request HTTP 请求，body 可含 status / maxApps / allowPrivateApps
 * @param context 路由参数，id 为开发者 ID
 * @returns 更新后的开发者信息
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;

    const body: unknown = await request.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        "status、maxApps 或 allowPrivateApps 至少提供一个合法值",
        parsed.error.issues,
      );
    }

    const { status, maxApps, allowPrivateApps } = parsed.data;
    let developer = await getDeveloperById(id);

    if (status !== undefined) {
      developer = await setDeveloperStatus(id, status);
      await logAudit(
        session.username,
        "developer.status",
        developer.username,
        developer.status === "ACTIVE" ? "启用账号" : "停用账号",
      );
    }

    if (maxApps !== undefined || allowPrivateApps !== undefined) {
      developer = await updateDeveloperPermissions(id, { maxApps, allowPrivateApps });
      await logAudit(
        session.username,
        "developer.permissions",
        developer.username,
        `应用上限 ${developer.maxApps === 0 ? "不限" : developer.maxApps}，私有应用${
          developer.allowPrivateApps ? "允许" : "禁止"
        }`,
      );
    }

    return Response.json(
      {
        id: developer.id,
        username: developer.username,
        status: developer.status,
        maxApps: developer.maxApps,
        allowPrivateApps: developer.allowPrivateApps,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 查询开发者详情（供重置密码前确认）。
 * @param _request HTTP 请求
 * @param context 路由参数
 * @returns 开发者基本信息
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const developer = await getDeveloperById(id);
    return Response.json(
      {
        id: developer.id,
        username: developer.username,
        displayName: developer.displayName,
        status: developer.status,
        createdAt: developer.createdAt.toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
