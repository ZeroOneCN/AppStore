import { connection } from "next/server";
import { Suspense } from "react";
import { AuditLogList } from "@/components/audit-log-list";
import { ChangelogView } from "@/components/changelog-view";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { EmptyState } from "@/components/empty-state";
import { LogFilterBar } from "@/components/log-filter-bar";
import { PageHeader } from "@/components/page-header";
import { millisecondsAgo } from "@/lib/time";
import { requireDeveloperPage } from "@/server/http/guards";
import { AUDIT_ACTION_LABEL, listAuditLogs } from "@/server/services/audit.service";

/** 日志页查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 开发者可筛选的操作类型（仅开发者侧动作） */
const DEVELOPER_ACTIONS = Object.keys(AUDIT_ACTION_LABEL).filter((key) => key.startsWith("dev."));

/** 时间范围 → 毫秒 */
const RANGE_MS: Record<string, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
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
 * 开发者日志数据区：操作记录与更新日志两个页签。
 * @param props.searchParams 查询参数
 * @returns 日志页面
 */
async function DeveloperLogsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const session = await requireDeveloperPage("/developer/logs");

  const params = await searchParams;
  const tab = readParam(params, "tab") === "updates" ? "updates" : "operations";

  const tabs = (
    <ConsoleTabs
      items={[
        { href: "/developer/logs", label: "操作记录", active: tab === "operations" },
        {
          href: "/developer/logs?tab=updates",
          label: "更新日志",
          active: tab === "updates",
        },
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

  const keyword = readParam(params, "q").slice(0, 60);
  const action = readParam(params, "action");
  const range = readParam(params, "range");
  const span = RANGE_MS[range];

  const { items: logs, total, page, totalPages } = await listAuditLogs({
    page: readPage(params),
    pageSize: 20,
    actor: `dev:${session.username}`,
    keyword,
    action: DEVELOPER_ACTIONS.includes(action) ? action : "",
    from: span ? millisecondsAgo(span) : undefined,
  });

  const search = new URLSearchParams();
  if (keyword) search.set("q", keyword);
  if (action) search.set("action", action);
  if (span) search.set("range", range);

  const filtered = Boolean(keyword || action || span);

  return (
    <div className="w-full">
      <PageHeader
        title="日志中心"
        description={`共 ${total} 条${filtered ? "符合筛选条件" : ""}记录，仅展示当前账号的操作${
          totalPages > 1 ? `，当前第 ${page} / ${totalPages} 页` : ""
        }`}
      />

      {tabs}

      <LogFilterBar
        basePath="/developer/logs"
        actions={DEVELOPER_ACTIONS}
        keyword={keyword}
        action={action}
        range={span ? range : ""}
      />

      <div className="mt-4">
        {logs.length === 0 ? (
          <EmptyState
            title={filtered ? "没有符合筛选条件的记录" : "还没有操作记录"}
            description={
              filtered
                ? "换个关键词、操作类型或时间范围再试试"
                : "创建应用、上传版本或修改账号资料后会记录在这里"
            }
            compact
          />
        ) : (
          <AuditLogList
            items={logs}
            page={page}
            totalPages={totalPages}
            basePath="/developer/logs"
            query={search.toString()}
            compactActor
          />
        )}
      </div>
    </div>
  );
}

/**
 * 开发者日志中心页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function DeveloperLogsPage({ searchParams }: { searchParams: SearchParams }) {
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
      <DeveloperLogsContent searchParams={searchParams} />
    </Suspense>
  );
}
