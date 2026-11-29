import { z } from "zod";
import { ACHIEVEMENT_ICONS, ACHIEVEMENT_METRICS } from "@/lib/achievements";

/** 新建成就请求体 */
export const achievementCreateSchema = z.object({
  name: z.string().trim().min(1).max(20),
  description: z.string().trim().max(100).optional(),
  icon: z.enum(ACHIEVEMENT_ICONS),
  metric: z.enum(ACHIEVEMENT_METRICS),
  threshold: z.number().int().min(1).max(999_999_999),
  enabled: z.boolean().optional(),
});

/** 更新成就请求体，所有字段可选 */
export const achievementUpdateSchema = achievementCreateSchema.partial();

/** 成就系统总开关请求体 */
export const achievementSwitchSchema = z.object({
  enabled: z.boolean(),
});

/** 手动发放成就请求体 */
export const achievementGrantSchema = z.object({
  developerId: z.string().trim().min(1).max(64),
});

/** 标记成就通知已弹窗请求体 */
export const achievementSeenSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(64)).min(1).max(50),
});
