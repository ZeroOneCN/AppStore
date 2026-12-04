import { connection } from "next/server";
import { Suspense } from "react";
import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { PageHeader } from "@/components/page-header";
import { getAnalyticsOverview } from "@/server/services/analytics.service";
import type { DeveloperAnalyticsScope } from "@/server/services/analytics.service";
import { getVersionInsights } from "@/server/services/device-version.service";
import { listDeveloperApps } from "@/server/services/developer.service";
import { requireDeveloperPage } from "@/server/http/guards";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * 阅读时间范围参数：自定义起止日期优先，否则取预设天数。
 * @param params 查询参数
 * @returns 统计范围与当前预设
 */
function readRange(params: Record<string, string | string[] | undefined>): {
  days: number;
  start?: string;
  end?: string;
  preset: number | null;
} {
  const pick = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const start = pick(params.start);
  const end = pick(params.end);
  if (start && end && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return { days: 30, start, end, preset: null };
  }

  const rawDays = Number(pick(params.days));
  const days = [7, 30, 90, 365].includes(rawDays) ? rawDays : 30;
  return { days, preset: days };
}

/**
 * 阅读数据口径参数：缺省或非法值按全部可访问应用处理。
 * @param params 查询参数
 * @returns 统计口径
 */
function readScope(params: Record<string, string | string[] | undefined>): DeveloperAnalyticsScope {
  const raw = Array.isArray(params.scope) ? params.scope[0] : params.scope;
  return raw === "owned" || raw === "collaborator" ? raw : "all";
}

/**
 * 开发者数据统计：统计当前开发者可访问应用的 PV、下载与安装数据，
 * 并按「归属 / 协作」拆分口径。
 * 概览与完整明细共用同一组筛选参数。
 * @param props.searchParams 查询参数
 * @returns 统计内容
 */
async function DeveloperAnalyticsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const session = await requireDeveloperPage("/developer/analytics");

  const params = await searchParams;
  const range = readRange(params);
  const scope = readScope(params);
  const accessibleApps = await listDeveloperApps(session.sub);
  const apps = accessibleApps.filter((app) =>
    scope === "owned"
      ? app.accessRole === "OWNER"
      : scope === "collaborator"
        ? app.accessRole !== "OWNER"
        : true,
  );
  const rawAppId = Array.isArray(params.app) ? params.app[0] : params.app;
  const selectedAppId = apps.some((app) => app.id === rawAppId) ? (rawAppId ?? null) : null;
  const appOptions = apps.map((app) => ({ id: app.id, name: app.name }));

  const [data, versions] = await Promise.all([
    getAnalyticsOverview({
      days: range.days,
      start: range.start,
      end: range.end,
      developerId: session.sub,
      appId: selectedAppId,
      scope,
      detail: true,
    }),
    getVersionInsights({
      days: range.days,
      appId: selectedAppId,
      developerId: session.sub,
      scope,
      rowLimit: 60,
    }),
  ]);

  return (
    <div className="w-full">
      <PageHeader title="数据统计" description="你的应用流量、下载来源、安装与设备分布" />
      <AnalyticsDashboard
        data={data}
        versions={versions}
        appHrefBase="/developer/apps"
        preset={range.preset}
        apps={appOptions}
        selectedAppId={selectedAppId}
        scope={scope}
      />
    </div>
  );
}

/**
 * 开发者数据统计页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function DeveloperAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-[11px] bg-parchment" />
          <div className="console-metrics">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[104px] px-3 py-4">
                <div className="h-3 w-16 rounded bg-parchment" />
                <div className="mt-3 h-7 w-24 rounded bg-parchment" />
              </div>
            ))}
          </div>
          <div className="h-64 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <DeveloperAnalyticsContent searchParams={searchParams} />
    </Suspense>
  );
}
