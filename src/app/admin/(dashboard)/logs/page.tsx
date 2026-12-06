import { connection } from "next/server";
import { Suspense } from "react";
import { ClearLogsButton } from "@/components/admin/clear-logs-button";
import { AuditLogList } from "@/components/audit-log-list";
import { ChangelogView } from "@/components/changelog-view";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { EmptyState } from "@/components/empty-state";
import { LogFilterBar } from "@/components/log-filter-bar";
import { PageHeader } from "@/components/page-header";
import { formatDateTime } from "@/lib/format";
import { millisecondsAgo } from "@/lib/time";
import { AUDIT_ACTION_LABEL, listAuditLogs } from "@/server/services/audit.service";
import { requireAdminPage } from "@/server/http/guards";

/** 日志页查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 时间范围 → 毫秒 */
const RANGE_MS: Record<string, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/** 计入安全事件的认证类操作 */
const SECURITY_ACTIONS = new Set([
  "admin.login",
  "dev.login",
  "dev.register",
  "admin.password",
  "dev.password",
  "developer.create",
  "developer.status",
  "developer.reset-password",
]);

/** 快捷筛选：归属与协作相关动作，覆盖一次变化的多个 action */
const ACTION_PRESETS: Record<string, string[]> = {
  transfer: ["app.transfer"],
  collaborator: ["app.collaborator.add", "app.collaborator.remove"],
};

/**
 * 读取单个查询参数。
 * @param params 查询参数
 * @param key 参数名
 * @returns 字符串值
 */
function readParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const value = params[key];
  return (typeof value === "string" ? value : Array.isArray(value) ? value[0] : "") ?? "";
}

/**
 * 解析页码，非法值回退为 1。
 * @param params 查询参数
 * @returns 页码
 */
function readPage(params: Record<string, string | string[] | undefined>): number {
  const page = Number(readParam(params, "page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/**
 * 安全事件页签：从最近 7 天审计记录中筛选认证类操作，并汇总 24 小时登录情况。
 * @returns 安全事件视图
 */
async function SecurityPanel() {
  const dayAgo = millisecondsAgo(RANGE_MS["24h"]).getTime();
  const page = await listAuditLogs({
    page: 1,
    pageSize: 100,
    from: millisecondsAgo(RANGE_MS["7d"]),
  });

  const events = page.items.filter((item) => SECURITY_ACTIONS.has(item.action));
  const recent = events.filter((item) => new Date(item.createdAt).getTime() >= dayAgo);
  const loginCount = recent.filter(
    (item) => item.action === "admin.login" || item.action === "dev.login",
  ).length;
  const ipCount = new Set(recent.map((item) => item.ip).filter(Boolean)).size;
  const latest = events[0] ?? null;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
      <section className="table-shell overflow-hidden">
        <div className="border-b border-hairline px-5 py-4">
          <h2 className="text-sm font-semibold">安全事件</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            最近 7 天、最近 100 条审计记录中的登录、改密与开发者账号操作
          </p>
        </div>

        {events.length === 0 ? (
          <EmptyState
            title="还没有安全相关记录"
            description="登录、修改密码或调整开发者账号后会记录在这里"
            compact
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {events.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <time className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {formatDateTime(item.createdAt)}
                </time>
                <span className="text-[13px] font-medium text-ink">
                  {AUDIT_ACTION_LABEL[item.action] ?? item.action}
                </span>
                <span className="text-[12px] text-ink-muted">{item.actor}</span>
                {item.ip ? (
                  <span className="ml-auto text-[11px] text-ink-muted">
                    {item.ip}
                    {item.ipLocation ? ` · ${item.ipLocation}` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="surface p-5">
        <h2 className="text-sm font-semibold">安全提示</h2>
        <dl className="mt-4 space-y-3 text-[12px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-muted">24 小时登录</dt>
            <dd className="font-medium tabular-nums">{loginCount} 次</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-muted">24 小时来源 IP</dt>
            <dd className="font-medium tabular-nums">{ipCount} 个</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-muted">最近一次安全事件</dt>
            <dd className="font-medium">{latest ? formatDateTime(latest.createdAt) : "—"}</dd>
          </div>
        </dl>
        <p className="mt-4 border-t border-hairline pt-3 text-[11px] leading-5 text-ink-muted">
          登录失败与限流事件尚未写入审计日志，当前安全页只基于成功登录与账号操作推导；如需完整安全事件需扩展审计记录。
        </p>
      </aside>
    </div>
  );
}

/**
 * 日志中心数据区：操作记录、安全事件与更新日志三个页签。
 * @param props.searchParams 查询参数
 * @returns 日志页面
 */
async function LogsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  await requireAdminPage();

  const params = await searchParams;
  const rawTab = readParam(params, "tab");
  const tab = rawTab === "security" ? "security" : rawTab === "updates" ? "updates" : "operations";

  const tabs = (
    <ConsoleTabs
      items={[
        { href: "/admin/logs", label: "操作记录", active: tab === "operations" },
        { href: "/admin/logs?tab=security", label: "安全事件", active: tab === "security" },
        { href: "/admin/logs?tab=updates", label: "更新日志", active: tab === "updates" },
      ]}
    />
  );

  if (tab === "updates") {
    return (
      <div className="w-full">
        <PageHeader title="日志中心" description="站点与客户端的版本更新记录" />
        {tabs}
        <ChangelogView />
      </div>
    );
  }

  if (tab === "security") {
    return (
      <div className="w-full">
        <PageHeader title="日志中心" description="登录、改密与账号操作的安全视图" />
        {tabs}
        <SecurityPanel />
      </div>
    );
  }

  const keyword = readParam(params, "q").slice(0, 60);
  const action = readParam(params, "action");
  const presetKey = readParam(params, "preset");
  const presetActions = ACTION_PRESETS[presetKey] ?? [];
  const range = readParam(params, "range");
  const span = RANGE_MS[range];

  const result = await listAuditLogs({
    page: readPage(params),
    pageSize: 20,
    keyword,
    action: presetActions.length ? "" : action in AUDIT_ACTION_LABEL ? action : "",
    actions: presetActions,
    from: span ? millisecondsAgo(span) : undefined,
  });
  const { items: logs, total, page, totalPages } = result;

  const search = new URLSearchParams();
  if (keyword) search.set("q", keyword);
  if (presetActions.length) search.set("preset", presetKey);
  else if (action) search.set("action", action);
  if (span) search.set("range", range);

  const filtered = Boolean(keyword || action || presetActions.length || span);

  return (
    <div className="w-full">
      <PageHeader
        title="日志中心"
        description={`共 ${total} 条${filtered ? "符合筛选条件" : ""}记录，记录来源 IP 便于追溯${
          totalPages > 1 ? `，当前第 ${page} / ${totalPages} 页` : ""
        }`}
        actions={<ClearLogsButton />}
      />

      <ConsoleTabs
        items={[
          { href: "/admin/logs", label: "操作记录", active: true },
          { href: "/admin/logs?tab=security", label: "安全事件", active: false },
          { href: "/admin/logs?tab=updates", label: "更新日志", active: false },
        ]}
      />

      <LogFilterBar
        basePath="/admin/logs"
        actions={Object.keys(AUDIT_ACTION_LABEL)}
        keyword={keyword}
        action={action}
        range={span ? range : ""}
        preset={presetActions.length ? presetKey : ""}
      />

      <div className="mt-4">
        {logs.length === 0 ? (
          <EmptyState
            title={filtered ? "没有符合筛选条件的记录" : "还没有操作记录"}
            description={
              filtered
                ? "换个关键词、操作类型或时间范围再试试"
                : "创建应用、上传版本或修改设置后会记录在这里"
            }
            compact
          />
        ) : (
          <AuditLogList
            items={logs}
            page={page}
            totalPages={totalPages}
            basePath="/admin/logs"
            query={search.toString()}
          />
        )}
      </div>
    </div>
  );
}

/**
 * 后台日志中心页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminLogsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-48 rounded-xl bg-parchment" />
          <div className="h-9 w-56 rounded-[8px] bg-parchment" />
          <div className="h-72 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <LogsContent searchParams={searchParams} />
    </Suspense>
  );
}
