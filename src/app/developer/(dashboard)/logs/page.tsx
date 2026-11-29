import { connection } from "next/server";
import { Suspense } from "react";
import { AuditLogList } from "@/components/audit-log-list";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireDeveloperPage } from "@/server/http/guards";
import { listAuditLogs } from "@/server/services/audit.service";

/** 日志页查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * 解析页码，非法值回退为 1。
 * @param params 查询参数
 * @returns 页码
 */
function readPage(params: Record<string, string | string[] | undefined>): number {
  const value = params.page;
  const raw = typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/**
 * 开发者操作日志数据区：仅展示当前账号的操作记录。
 * @param props.searchParams 查询参数
 * @returns 日志页面
 */
async function DeveloperLogsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const session = await requireDeveloperPage("/developer/logs");

  const params = await searchParams;
  const { items: logs, total, page, totalPages } = await listAuditLogs(
    readPage(params),
    20,
    `dev:${session.username}`,
  );

  return (
    <div className="w-full">
      <PageHeader
        title="操作日志"
        description={`共 ${total} 条记录，仅展示当前账号的操作${totalPages > 1 ? `，当前第 ${page} / ${totalPages} 页` : ""}`}
      />

      {logs.length === 0 ? (
        <EmptyState
          title="还没有操作记录"
          description="创建应用、上传版本或修改账号资料后会记录在这里"
          compact
        />
      ) : (
        <AuditLogList
          items={logs}
          page={page}
          totalPages={totalPages}
          basePath="/developer/logs"
          compactActor
        />
      )}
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
          <div className="h-10 w-48 rounded-xl bg-black/[0.06] dark:bg-white/10" />
          <div className="h-72 rounded-[22px] bg-black/[0.05] dark:bg-white/[0.07]" />
        </div>
      }
    >
      <DeveloperLogsContent searchParams={searchParams} />
    </Suspense>
  );
}
