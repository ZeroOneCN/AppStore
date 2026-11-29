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
});

/** 更新分区请求体，所有字段可选 */
export const sectionUpdateSchema = z.object({
  name: z.string().trim().min(1).max(20).optional(),
  mode: z.enum(["RELEASE", "WEB"]).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});
