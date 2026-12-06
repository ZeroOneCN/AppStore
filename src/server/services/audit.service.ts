import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { logger } from "../infra/logger";
import { lookupIpLocations } from "./ip-location.service";

/** 审计日志条目 */
export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  ip: string;
  /** 来源 IP 归属地，解析失败时为空 */
  ipLocation?: string;
  createdAt: string;
}

/**
 * 从转发链中取出首个 IP，并去掉 IPv4-mapped 前缀与端口。
 * @param raw 审计日志中的 IP 文本，可能是 `a, b` 形式的代理链
 * @returns 用于归属地查询的单个 IP
 */
function primaryIp(raw: string): string {
  const first = (raw.split(",")[0] ?? "").trim();
  if (!first) return "";
  return first.replace(/^::ffff:/i, "").replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
}

/** 审计日志分页结果 */
export interface AuditLogPage {
  items: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** 操作类型 → 中文名称 */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "admin.login": "登录后台",
  "admin.password": "修改密码",
  "logs.clear": "清空日志",
  "settings.update": "更新站点设置",
  "settings.registration": "调整注册模式",
  "invite.create": "生成邀请码",
  "invite.delete": "删除邀请码",
  "dev.register": "开发者注册",
  "app.create": "创建应用",
  "app.update": "更新应用",
  "app.transfer": "转移应用归属",
  "app.collaborator.add": "添加应用协作者",
  "app.collaborator.remove": "移除应用协作者",
  "app.delete": "删除应用",
  "release.upload": "上传版本",
  "release.publish": "发布版本",
  "release.set-current": "切换当前版本",
  "release.archive": "归档版本",
  "release.delete": "删除版本",
  "developer.create": "创建开发者",
  "developer.status": "调整开发者状态",
  "developer.reset-password": "重置开发者密码",
  "announcement.create": "发布公告",
  "announcement.update": "更新公告",
  "announcement.delete": "删除公告",
  "dev.login": "开发者登录",
  "dev.password": "开发者修改密码",
  "dev.profile": "开发者更新资料",
  "dev.app.create": "开发者创建应用",
  "dev.app.update": "开发者更新应用",
  "dev.release.upload": "开发者上传版本",
  "dev.release.set-current": "开发者切换当前版本",
  "dev.release.archive": "开发者归档版本",
  "dev.release.delete": "开发者删除版本",
  "dev.release.update": "开发者更新版本",
  "dev.release.overwrite": "开发者覆盖上传版本",
  "dev.release.prune": "开发者清理旧版本",
  "dev.screenshot.reorder": "开发者调整截图顺序",
  "dev.apikey.create": "签发 API Key",
  "dev.apikey.revoke": "吊销 API Key",
  "dev.apikey.rotate": "轮换 API Key",
  "screenshot.reorder": "调整截图顺序",
  "release.update": "更新版本",
  "section.create": "创建分区",
  "section.update": "更新分区",
  "section.delete": "删除分区",
  "section.reorder": "调整分区顺序",
  "recommendation.update": "更新首页推荐",
  "recommendation.smart": "智能推荐排榜",
  "developer.permissions": "调整开发者权限",
};

/**
 * 从当前请求头读取来源 IP，反向代理场景保留完整转发链。
 * 无请求上下文时返回空字符串。
 * @returns 客户端 IP 文本
 */
async function requestIp(): Promise<string> {
  try {
    const store = await headers();
    const forwarded = store.get("x-forwarded-for");
    if (forwarded) {
      const chain = forwarded
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .join(", ");
      if (chain) return chain.slice(0, 200);
    }
    const realIp = store.get("x-real-ip");
    if (realIp) return realIp.slice(0, 200);
    return "";
  } catch {
    return "";
  }
}

/**
 * 写入一条审计日志；失败只记录日志，不影响主流程。
 * @param actor 操作者用户名
 * @param action 操作类型
 * @param target 操作对象
 * @param detail 补充说明
 * @returns 无
 */
export async function logAudit(
  actor: string,
  action: string,
  target = "",
  detail = "",
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: { actor, action, target, detail, ip: await requestIp() },
    });
  } catch (error) {
    logger.error("写入审计日志失败", {
      action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** 审计日志查询条件 */
export interface AuditLogQuery {
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
  /** 仅看某个操作者的记录（开发者为 `dev:用户名`） */
  actor?: string;
  /** 操作类型精确匹配，取值见 AUDIT_ACTION_LABEL 的键 */
  action?: string;
  /** 多操作类型匹配（如协作者变更），优先于 action */
  actions?: string[];
  /** 关键词，匹配对象、说明、操作者与来源 IP */
  keyword?: string;
  /** 起始时间（含） */
  from?: Date;
  /** 结束时间（含） */
  to?: Date;
}

/**
 * 分页查询审计日志，支持按操作者、操作类型、关键词与时间范围筛选。
 * @param query 查询条件
 * @returns 分页结果（时间倒序）
 */
export async function listAuditLogs(query: AuditLogQuery = {}): Promise<AuditLogPage> {
  const safePage = Math.max(1, Math.floor(query.page ?? 1));
  const safeSize = Math.min(100, Math.max(1, Math.floor(query.pageSize ?? 20)));
  const keyword = (query.keyword ?? "").trim();

  const where: Prisma.AuditLogWhereInput = {
    ...(query.actor ? { actor: query.actor } : {}),
    ...(query.actions?.length
      ? { action: { in: query.actions } }
      : query.action
        ? { action: query.action }
        : {}),
    ...(keyword
      ? {
          OR: [
            { target: { contains: keyword } },
            { detail: { contains: keyword } },
            { actor: { contains: keyword } },
            { ip: { contains: keyword } },
          ],
        }
      : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
  };

  const total = await prisma.auditLog.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const current = Math.min(safePage, totalPages);

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (current - 1) * safeSize,
    take: safeSize,
  });

  // 归属地查询失败时只展示 IP，不影响日志页加载
  const locations = await lookupIpLocations(rows.map((row) => primaryIp(row.ip)));

  return {
    items: rows.map((row) => {
      const primary = primaryIp(row.ip);
      const ipLocation = primary ? locations.get(primary) : undefined;
      return {
        id: row.id,
        actor: row.actor,
        action: row.action,
        target: row.target,
        detail: row.detail,
        ip: row.ip,
        ...(ipLocation ? { ipLocation } : {}),
        createdAt: row.createdAt.toISOString(),
      };
    }),
    total,
    page: current,
    pageSize: safeSize,
    totalPages,
  };
}

/**
 * 清空全部审计日志。
 * @returns 删除条数
 */
export async function clearAuditLogs(): Promise<number> {
  const result = await prisma.auditLog.deleteMany();
  return result.count;
}
