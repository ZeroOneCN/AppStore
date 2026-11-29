import { z } from "zod";

/** 新建分区请求体 */
export const sectionCreateSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z][A-Za-z0-9_]{1,23}$/, "分区标识只能包含字母、数字与下划线，且以字母开头"),
  name: z.string().trim().min(1).max(20),
  mode: z.enum(["RELEASE", "WEB"]),
  /** 安装包类型，网页作品会自动归一为 NONE */
  artifact: z.enum(["APK", "IPA", "HAP", "NONE"]).optional(),
});

/** 更新分区请求体，所有字段可选 */
export const sectionUpdateSchema = z.object({
  name: z.string().trim().min(1).max(20).optional(),
  mode: z.enum(["RELEASE", "WEB"]).optional(),
  artifact: z.enum(["APK", "IPA", "HAP", "NONE"]).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

/** 分区批量排序请求体 */
export const sectionOrderSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(64)).min(1).max(100),
});
