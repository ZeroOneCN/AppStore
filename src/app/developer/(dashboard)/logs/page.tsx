import { connection } from "next/server";
import { Suspense } from "react";
import { AuditLogList } from "@/components/audit-log-list";
import { EmptyState } from "@/components/empty-state";
import { LogFilterBar } from "@/components/log-filter-bar";
import { PageHeader } from "@/components/page-header";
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
 * 开发者操作日志数据区：仅展示当前账号的操作记录，支持关键词、操作类型与时间范围筛选。
 * @param props.searchParams 查询参数
 * @returns 日志页面
 */
async function DeveloperLogsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const session = await requireDeveloperPage("/developer/logs");

  const params = await searchParams;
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
    from: span ? new Date(Date.now() - span) : undefined,
  });

  const search = new URLSearchParams();
  if (keyword) search.set("q", keyword);
  if (action) search.set("action", action);
  if (span) search.set("range", range);

  const filtered = Boolean(keyword || action || span);

  return (
    <div className="w-full">
      <PageHeader
        title="操作日志"
        description={`共 ${total} 条${filtered ? "符合筛选条件" : ""}记录，仅展示当前账号的操作${
          totalPages > 1 ? `，当前第 ${page} / ${totalPages} 页` : ""
        }`}
      />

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
 * 开发者操作日志页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function DeveloperLogsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-48 rounded-xl bg-parchment" />
          <div className="h-72 rounded-[18px] bg-parchment" />
        </div>
      }
    >
      <DeveloperLogsContent searchParams={searchParams} />
    </Suspense>
  );
}
