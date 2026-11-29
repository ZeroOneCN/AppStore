import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { AUDIT_ACTION_LABEL, type AuditEntry } from "@/server/services/audit.service";

/**
 * 审计日志列表：手机端卡片、桌面端表格与分页。
 * 管理员与开发者后台共用，保证两侧展示一致。
 * @param props.items 当前页日志
 * @param props.page 当前页码
 * @param props.totalPages 总页数
 * @param props.basePath 分页链接的基础路径
 * @param props.compactActor 是否去掉 `dev:` 前缀，仅展示账号名称
 * @returns 日志列表
 */
export function AuditLogList({
  items,
  page,
  totalPages,
  basePath,
  compactActor = false,
}: {
  items: AuditEntry[];
  page: number;
  totalPages: number;
  basePath: string;
  compactActor?: boolean;
}) {
  /**
   * 格式化操作者展示文本。
   * @param actor 日志中的操作者
   * @returns 展示文本
   */
  function actorText(actor: string): string {
    return compactActor ? actor.replace(/^dev:/, "") : actor;
  }

  return (
    <>
      {/* 手机端使用卡片列表，避免横向滚动表格 */}
      <div className="space-y-2 md:hidden">
        {items.map((log) => (
          <article key={log.id} className="surface p-3.5 text-sm">
            <div className="flex items-start justify-between gap-2">
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand">
                {AUDIT_ACTION_LABEL[log.action] ?? log.action}
              </span>
              <time className="shrink-0 text-[11px] text-neutral-500 dark:text-neutral-400">
                {formatDateTime(log.createdAt)}
              </time>
            </div>
            <p className="mt-2 truncate">{log.target || "—"}</p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              {actorText(log.actor)} · {log.ip || "未知 IP"}
            </p>
            {log.ipLocation ? (
              <p className="text-[11px] text-neutral-400">{log.ipLocation}</p>
            ) : null}
            {log.detail ? (
              <p className="mt-1 leading-6 break-words text-neutral-500 dark:text-neutral-400">
                {log.detail}
              </p>
            ) : null}
          </article>
        ))}
      </div>

      <div className="surface hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="text-neutral-500 dark:text-neutral-400">
            <tr className="border-b border-black/[0.07] dark:border-white/10">
              <th className="px-4 py-3 text-left font-medium">时间</th>
              <th className="px-3 py-3 text-left font-medium">操作者</th>
              <th className="px-3 py-3 text-left font-medium">操作</th>
              <th className="px-3 py-3 text-left font-medium">对象</th>
              <th className="px-3 py-3 text-left font-medium">来源 IP</th>
              <th className="px-4 py-3 text-left font-medium">说明</th>
            </tr>
          </thead>
          <tbody>
            {items.map((log) => (
              <tr
                key={log.id}
                className="border-b border-black/[0.05] last:border-0 dark:border-white/[0.08]"
              >
                <td className="px-4 py-3 whitespace-nowrap text-neutral-500 dark:text-neutral-400">
                  {formatDateTime(log.createdAt)}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{actorText(log.actor)}</td>
                <td className="px-3 py-3">
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand">
                    {AUDIT_ACTION_LABEL[log.action] ?? log.action}
                  </span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{log.target || "—"}</td>
                <td className="max-w-[240px] px-3 py-3 align-top">
                  <span className="block font-mono text-[11px] break-all text-neutral-500 dark:text-neutral-400">
                    {log.ip || "—"}
                  </span>
                  {log.ipLocation ? (
                    <span className="mt-0.5 block text-[11px] text-neutral-400">
                      {log.ipLocation}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400">
                  {log.detail || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav className="mt-4 flex items-center justify-between gap-3" aria-label="日志分页">
        <span className="text-neutral-500 dark:text-neutral-400">
          第 {page} / {totalPages} 页
        </span>
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Link href={`${basePath}?page=${page - 1}`} className="btn-secondary min-h-9 px-4 py-2 text-sm">
              上一页
            </Link>
          ) : (
            <span className="btn-secondary min-h-9 cursor-not-allowed px-4 py-2 text-sm opacity-50">
              上一页
            </span>
          )}
          {page < totalPages ? (
            <Link href={`${basePath}?page=${page + 1}`} className="btn-secondary min-h-9 px-4 py-2 text-sm">
              下一页
            </Link>
          ) : (
            <span className="btn-secondary min-h-9 cursor-not-allowed px-4 py-2 text-sm opacity-50">
              下一页
            </span>
          )}
        </div>
      </nav>
    </>
  );
}
