import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { getAdminStats, listAdminApps } from "@/server/services/app.service";
import { getAnalyticsOverview } from "@/server/services/analytics.service";
import { getVersionInsights } from "@/server/services/device-version.service";
import { requireAdminPage } from "@/server/http/guards";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * 统计指标卡片。
 * @param props.label 指标名称
 * @param props.value 指标数值
 * @param props.hint 补充说明
 * @returns 统计卡片
 */
function MetricCard({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value.toLocaleString("zh-CN")}</p>
      <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>
    </div>
  );
}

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
 * 统计页数据区。
 * @param props.searchParams 查询参数
 * @returns 流量、下载、安装分析与应用规模
 */
async function StatsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  await requireAdminPage();

  const params = await searchParams;
  const range = readRange(params);
  const apps = await listAdminApps();
  const rawAppId = Array.isArray(params.app) ? params.app[0] : params.app;
  const selectedAppId = apps.some((app) => app.id === rawAppId) ? (rawAppId ?? null) : null;
  const [analytics, stats, versions] = await Promise.all([
    getAnalyticsOverview({
      days: range.days,
      start: range.start,
      end: range.end,
      appId: selectedAppId,
    }),
    getAdminStats(),
    getVersionInsights({ days: range.days, appId: selectedAppId }),
  ]);

  return (
    <div className="w-full">
      <PageHeader title="数据统计" description="页面流量、下载来源、安装构成与设备分布" />

      <AnalyticsDashboard
        data={analytics}
        versions={versions}
        appHrefBase="/admin/apps"
        rangeBasePath="/admin/stats"
        preset={range.preset}
        apps={apps.map((app) => ({ id: app.id, name: app.name }))}
        selectedAppId={selectedAppId}
      />

      <section className="mt-6">
        <h2 className="text-sm font-semibold">应用规模</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="应用总数"
            value={stats.appTotal}
            hint={stats.sectionCounts.map((item) => `${item.name} ${item.count}`).join(" · ") || "按分区统计"}
          />
          <MetricCard label="已发布应用" value={stats.publishedCount} hint="至少有一个正式版本" />
          <MetricCard label="版本总数" value={stats.releaseTotal} hint="包含草稿与已归档" />
          <MetricCard label="累计下载" value={stats.totalDownloads} hint="按成功响应计数" />
        </div>
      </section>
    </div>
  );
}

/**
 * 后台统计页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminStatsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-parchment" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[104px] rounded-[18px] bg-parchment" />
            ))}
          </div>
          <div className="h-64 rounded-[18px] bg-parchment" />
        </div>
      }
    >
      <StatsContent searchParams={searchParams} />
    </Suspense>
  );
}
