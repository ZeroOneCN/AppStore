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
 * @param props.query 需要随分页保留的筛选查询串（不含 page）
 * @param props.compactActor 是否去掉 `dev:` 前缀，仅展示账号名称
 * @returns 日志列表
 */
export function AuditLogList({
  items,
  page,
  totalPages,
  basePath,
  query = "",
  compactActor = false,
}: {
  items: AuditEntry[];
  page: number;
  totalPages: number;
  basePath: string;
  query?: string;
  compactActor?: boolean;
}) {
  /**
   * 拼接分页链接，保留当前筛选条件。
   * @param target 目标页码
   * @returns 完整链接
   */
  function pageHref(target: number): string {
    const search = query ? `${query}&page=${target}` : `page=${target}`;
    return `${basePath}?${search}`;
  }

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
          <article key={log.id} className="console-panel p-3.5">
            <div className="flex items-start justify-between gap-2">
              <span className="status-pill status-pill--info status-pill--plain">
                {AUDIT_ACTION_LABEL[log.action] ?? log.action}
              </span>
              <time className="shrink-0 text-[11px] text-ink-muted">
                {formatDateTime(log.createdAt)}
              </time>
            </div>
            <p className="mt-2 truncate text-[13px]">{log.target || "—"}</p>
            <p className="mt-1 text-[11px] text-ink-muted">
              {actorText(log.actor)} · {log.ip || "未知 IP"}
            </p>
            {log.ipLocation ? (
              <p className="text-[11px] text-ink-muted">{log.ipLocation}</p>
            ) : null}
            {log.detail ? (
              <p className="mt-1 text-[12px] leading-6 break-words text-ink-muted">{log.detail}</p>
            ) : null}
          </article>
        ))}
      </div>

      <div className="console-panel hidden md:block">
        <div className="console-table-wrap">
          <table className="console-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作者</th>
                <th>操作</th>
                <th>对象</th>
                <th>来源 IP</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {items.map((log) => (
                <tr key={log.id}>
                  <td className="is-nowrap is-muted">{formatDateTime(log.createdAt)}</td>
                  <td className="is-nowrap">{actorText(log.actor)}</td>
                  <td>
                    <span className="status-pill status-pill--info status-pill--plain">
                      {AUDIT_ACTION_LABEL[log.action] ?? log.action}
                    </span>
                  </td>
                  <td className="is-nowrap">{log.target || "—"}</td>
                  <td className="align-top">
                    <span className="block font-mono text-[11px] whitespace-nowrap text-ink-muted">
                      {log.ip || "—"}
                    </span>
                    {log.ipLocation ? (
                      <span className="mt-0.5 block text-[11px] leading-4 break-keep text-ink-muted">
                        {log.ipLocation}
                      </span>
                    ) : null}
                  </td>
                  <td className="min-w-[200px] break-words text-ink-muted">{log.detail || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="console-panel__foot flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-ink-muted">
            第 {page} / {totalPages} 页
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="btn-secondary btn-sm">
                上一页
              </Link>
            ) : (
              <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">上一页</span>
            )}
            {/* 页码窗口：首页、末页与当前页附近 1 页，其余折叠为省略号 */}
            {Array.from({ length: totalPages }, (_, index) => index + 1)
              .filter(
                (target) => target === 1 || target === totalPages || Math.abs(target - page) <= 1,
              )
              .map((target, index, list) => (
                <span key={target} className="flex items-center gap-1.5">
                  {index > 0 && target - list[index - 1] > 1 ? (
                    <span className="px-1 text-[11px] text-ink-muted">…</span>
                  ) : null}
                  {target === page ? (
                    <span className="grid h-8 min-w-8 place-items-center rounded-[6px] bg-[var(--claude-coral-active)] px-2.5 text-[12px] font-medium text-white tabular-nums">
                      {target}
                    </span>
                  ) : (
                    <Link
                      href={pageHref(target)}
                      className="grid h-8 min-w-8 place-items-center rounded-[6px] px-2.5 text-[12px] text-ink-muted transition hover:bg-[var(--claude-soft)] hover:text-ink tabular-nums"
                    >
                      {target}
                    </Link>
                  )}
                </span>
              ))}
            {page < totalPages ? (
              <Link href={pageHref(page + 1)} className="btn-secondary btn-sm">
                下一页
              </Link>
            ) : (
              <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">下一页</span>
            )}
          </div>
        </div>
      </div>

      <nav className="mt-4 flex items-center justify-between gap-3 md:hidden" aria-label="日志分页">
        <span className="text-[12px] text-ink-muted">
          第 {page} / {totalPages} 页
        </span>
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn-secondary btn-sm">
              上一页
            </Link>
          ) : (
            <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">上一页</span>
          )}
          {page < totalPages ? (
            <Link href={pageHref(page + 1)} className="btn-secondary btn-sm">
              下一页
            </Link>
          ) : (
            <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">下一页</span>
          )}
        </div>
      </nav>
    </>
  );
}
