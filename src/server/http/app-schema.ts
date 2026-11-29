import { z } from "zod";

/** 应用基础字段校验，创建与更新共用 */
const baseAppSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "访问标识只能包含小写字母、数字与短横线"),
  name: z.string().trim().min(1).max(60),
  summary: z.string().trim().min(1).max(120),
  description: z.string().max(5000).optional(),
  /** 分区标识，取值由后台「分区管理」维护 */
  type: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Z][A-Z0-9_]{1,23}$/, "分区标识不合法"),
  category: z.string().trim().min(1).max(30),
  tags: z.array(z.string().trim().min(1).max(20)).max(10).optional(),
  /** 访问链接仅允许 http(s)，禁止 javascript: 等危险协议 */
  webUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value === "" || /^https?:\/\/\S+$/i.test(value), {
      message: "访问链接需以 http:// 或 https:// 开头",
    })
    .nullable()
    .optional(),
  /** Android 包名格式 */
  packageName: z
    .string()
    .trim()
    .max(128)
    .refine(
      (value) => value === "" || /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(value),
      { message: "包名格式不正确" },
    )
    .nullable()
    .optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  pinned: z.boolean().optional(),
  /** 归属开发者 ID，null 表示改回管理员直接管理 */
  developerId: z.string().trim().min(1).max(64).nullable().optional(),
});

/** 创建应用请求体 */
export const appCreateSchema = baseAppSchema;

/** 更新应用请求体，所有字段可选 */
export const appUpdateSchema = baseAppSchema.partial();
