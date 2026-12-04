import { z } from "zod";
import { requireDeveloperWrite } from "@/server/http/session";
import { AppError, toErrorResponse } from "@/server/infra/errors";
import { logAudit } from "@/server/services/audit.service";
import { updateDeveloperProfile } from "@/server/services/developer.service";

/** 更新开发者资料请求体 */
const profileSchema = z.object({
  username: z.string().trim().min(3).max(32),
  displayName: z.string().trim().max(40).optional(),
});

/**
 * 更新当前开发者的账户名称与显示名。
 * @param request HTTP 请求，body 为 { username, displayName? }
 * @returns 更新后的资料
 */
export async function PUT(request: Request): Promise<Response> {
  try {
    const session = await requireDeveloperWrite();
    if (session.appId) {
      throw new AppError("FORBIDDEN", "应用范围 Key 不能修改账号资料");
    }
    const body: unknown = await request.json().catch(() => null);
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "请填写 3-32 位账户名称", parsed.error.issues);
    }

    const developer = await updateDeveloperProfile(session.sub, {
      username: parsed.data.username,
      displayName: parsed.data.displayName ?? "",
    });

    await logAudit(
      `dev:${developer.username}`,
      "dev.profile",
      developer.username,
      session.username === developer.username
        ? "更新开发者资料"
        : `账户名称 ${session.username} → ${developer.username}`,
    );

    return Response.json(
      {
        id: developer.id,
        username: developer.username,
        displayName: developer.displayName,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
