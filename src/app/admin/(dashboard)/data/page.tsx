import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { PageHeader } from "@/components/page-header";
import { formatBytes } from "@/lib/format";
import { requireAdminPage } from "@/server/http/guards";
import { getAnalyticsOverview } from "@/server/services/analytics.service";
import { getAdminStats, listAdminApps } from "@/server/services/app.service";
import { getVersionInsights } from "@/server/services/device-version.service";
import { getTrafficStats, type TrafficStats } from "@/server/services/traffic.service";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 数据中心页签 */
type DataTab = "overview" | "traffic" | "apps" | "installs";

/** 可选统计范围 */
const DAY_OPTIONS = [7, 30, 90, 365];

/**
 * 读取单个查询参数。
 * @param params 查询参数
 * @param key 参数名
 * @returns 字符串值
 */
function readParam(params: Record<string, string | string[] | undefined>, key: string): string {
  const value = params[key];
  return (typeof value === "string" ? value : Array.isArray(value) ? value[0] : "") ?? "";
}

/**
 * 读取页签，非法值回退到数据概览。
 * @param params 查询参数
 * @returns 当前页签
 */
function readTab(params: Record<string, string | string[] | undefined>): DataTab {
  const raw = readParam(params, "tab");
  // versions 作为旧命名兼容，统一落到 installs（版本留存）页签
  if (raw === "versions") return "installs";
  return raw === "traffic" || raw === "apps" || raw === "installs" ? raw : "overview";
}

/**
 * 读取统计天数。
 * @param params 查询参数
 * @returns 统计天数
 */
function readDays(params: Record<string, string | string[] | undefined>): number {
  const raw = Number(readParam(params, "days"));
  return DAY_OPTIONS.includes(raw) ? raw : 30;
}

/**
 * 阅读时间范围：自定义起止优先，否则取预设天数。
 * @param params 查询参数
 * @returns 统计范围
 */
function readRange(params: Record<string, string | string[] | undefined>): {
  days: number;
  start?: string;
  end?: string;
  preset: number | null;
} {
  const start = readParam(params, "start");
  const end = readParam(params, "end");
  if (start && end && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return { days: 30, start, end, preset: null };
  }
  const rawDays = Number(readParam(params, "days"));
  const days = [7, 30, 90, 365].includes(rawDays) ? rawDays : 30;
  return { days, preset: days };
}

/** 指标卡片 */
function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>
    </div>
  );
}

/** 范围切换胶囊 */
function DayChips({ tab, days }: { tab: DataTab; days: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {DAY_OPTIONS.filter((day) => day !== 365).map((day) => (
        <Link
          key={day}
          href={`/admin/data?tab=${tab}&days=${day}`}
          className={`rounded-[8px] px-3.5 py-1.5 text-xs font-medium transition ${
            day === days
              ? "bg-[var(--claude-strong)] text-ink"
              : "bg-parchment text-ink-muted hover:text-ink"
          }`}
        >
          近 {day} 天
        </Link>
      ))}
    </div>
  );
}

/**
 * 每日流量柱状图。
 * @param props.stats 流量统计结果
 * @returns 图表区块
 */
function TrafficChart({ stats }: { stats: TrafficStats }) {
  const maxBytes = Math.max(...stats.daily.map((point) => point.bytes), 1);
  const first = stats.daily[0]?.date.slice(5) ?? "";
  const last = stats.daily[stats.daily.length - 1]?.date.slice(5) ?? "";

  return (
    <section className="surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">每日流量</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            峰值 {formatBytes(maxBytes)} · 共 {stats.daily.length} 天
          </p>
        </div>
        <p className="text-[11px] text-ink-muted">按北京时间自然日汇总</p>
      </div>

      <div className="mt-4 flex gap-2">
        <div className="flex h-44 w-14 shrink-0 flex-col justify-between pb-0.5 text-right text-[9px] leading-none text-ink-muted tabular-nums">
          <span>{formatBytes(maxBytes)}</span>
          <span>{formatBytes(Math.round(maxBytes / 2))}</span>
          <span>0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-hairline/70" />
            <span className="border-t border-hairline/50" />
            <span className="border-t border-hairline/70" />
          </div>
          <div className="relative flex h-44 items-end gap-[2px]">
            {stats.daily.map((point) => (
              <div
                key={point.date}
                className="group relative flex h-full min-w-0 flex-1 items-end"
                title={`${point.date} · ${formatBytes(point.bytes)} · 下载 ${point.downloads} 次`}
              >
                <div
                  className="w-full rounded-t-[3px] bg-brand/70 transition group-hover:bg-brand"
                  style={{
                    height: `${Math.max((point.bytes / maxBytes) * 100, point.bytes > 0 ? 2 : 0)}%`,
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-16 text-[10px] text-ink-muted">
        <span>{first}</span>
        <span>{stats.daily[Math.floor(stats.daily.length / 2)]?.date.slice(5) ?? ""}</span>
        <span>{last}</span>
      </div>
    </section>
  );
}

/**
 * 应用流量排行。
 * @param props.stats 流量统计结果
 * @returns 排行表格
 */
function TrafficRanking({ stats }: { stats: TrafficStats }) {
  return (
    <section className="table-shell overflow-hidden">
      <div className="border-b border-hairline px-5 py-4">
        <h2 className="text-sm font-semibold">应用流量排行</h2>
        <p className="mt-0.5 text-xs text-ink-muted">按区间内下载流量排序，最多展示 10 个应用</p>
      </div>

      {stats.apps.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted">该区间内还没有下载流量。</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-parchment/80 text-[11px] text-ink-muted">
              <tr className="border-b border-hairline">
                <th className="px-5 py-2.5 font-medium">应用</th>
                <th className="px-4 py-2.5 text-right font-medium">下载次数</th>
                <th className="px-4 py-2.5 text-right font-medium">流量</th>
                <th className="px-5 py-2.5 font-medium">占比</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {stats.apps.map((item) => (
                <tr key={item.appId}>
                  <td className="max-w-[220px] truncate px-5 py-3">{item.name}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {item.downloads.toLocaleString("zh-CN")}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatBytes(item.bytes)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-parchment">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.round(item.share * 100)}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {(item.share * 100).toFixed(1)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * 数据中心数据区：概览、流量、应用、版本四个页签。
 * @param props.searchParams 查询参数
 * @returns 数据中心内容
 */
async function DataContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const params = await searchParams;
  const tab = readTab(params);
  await requireAdminPage(`/admin/data${tab === "overview" ? "" : `?tab=${tab}`}`);

  const days = readDays(params);
  const range = readRange(params);
  const apps = await listAdminApps();
  const rawAppId = readParam(params, "app");
  const selectedAppId = apps.some((app) => app.id === rawAppId) ? rawAppId : null;

  const tabs = (
    <ConsoleTabs
      items={[
        { href: "/admin/data", label: "数据概览", active: tab === "overview" },
        { href: "/admin/data?tab=traffic", label: "流量", active: tab === "traffic" },
        { href: "/admin/data?tab=apps", label: "应用维度", active: tab === "apps" },
        { href: "/admin/data?tab=installs", label: "版本", active: tab === "installs" },
      ]}
    />
  );

  if (tab === "traffic") {
    const stats = await getTrafficStats(days);
    return (
      <div className="w-full">
        <PageHeader
          title="数据中心"
          description="页面流量、下载来源、安装构成与设备分布；流量按安装包实际体积统计"
        />
        {tabs}
        <DayChips tab="traffic" days={days} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="区间流量"
            value={formatBytes(stats.totalBytes)}
            hint={`近 ${stats.days} 天下载传输总量`}
          />
          <MetricCard
            label="下载次数"
            value={stats.downloadCount.toLocaleString("zh-CN")}
            hint="按成功响应计数"
          />
          <MetricCard
            label="安装次数"
            value={stats.installCount.toLocaleString("zh-CN")}
            hint="客户端上报的首次安装"
          />
          <MetricCard
            label="更新次数"
            value={stats.updateCount.toLocaleString("zh-CN")}
            hint="客户端上报的版本更新"
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="今日流量" value={formatBytes(stats.todayBytes)} hint="北京时间今日 00:00 起" />
          <MetricCard label="本月流量" value={formatBytes(stats.monthBytes)} hint="本月 1 日起累计" />
          <MetricCard label="平均单次下载" value={formatBytes(stats.averageBytes)} hint="区间总流量 ÷ 下载次数" />
          <MetricCard
            label="覆盖应用"
            value={stats.apps.length.toLocaleString("zh-CN")}
            hint="区间内有下载流量的应用"
          />
        </div>

        <div className="mt-6">
          <TrafficChart stats={stats} />
        </div>
        <div className="mt-6">
          <TrafficRanking stats={stats} />
        </div>
        <p className="mt-4 text-[11px] leading-5 text-ink-muted">
          流量按安装包实际体积 × 完整下载次数统计；仅从头开始的下载计入，断点续传的补传不重复计数。
        </p>
      </div>
    );
  }

  if (tab === "apps") {
    const analytics = await getAnalyticsOverview({ days, appId: selectedAppId });
    return (
      <div className="w-full">
        <PageHeader title="数据中心" description="按应用查看访问、下载与安装，点击应用进入管理页" />
        {tabs}
        <DayChips tab="apps" days={days} />

        <section className="table-shell overflow-hidden">
          <div className="border-b border-hairline px-5 py-4">
            <h2 className="text-sm font-semibold">应用排行</h2>
            <p className="mt-0.5 text-xs text-ink-muted">近 {days} 天，按下载次数排序</p>
          </div>

          {analytics.topApps.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-ink-muted">还没有应用统计数据。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-parchment/80 text-[11px] text-ink-muted">
                  <tr className="border-b border-hairline">
                    <th className="px-5 py-2.5 font-medium">应用</th>
                    <th className="px-4 py-2.5 text-right font-medium">页面浏览</th>
                    <th className="px-4 py-2.5 text-right font-medium">下载</th>
                    <th className="px-4 py-2.5 text-right font-medium">安装</th>
                    <th className="px-5 py-2.5 font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {analytics.topApps.map((app) => (
                    <tr key={app.id}>
                      <td className="max-w-[240px] truncate px-5 py-3">{app.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {app.pv.toLocaleString("zh-CN")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {app.downloads.toLocaleString("zh-CN")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {app.installs.toLocaleString("zh-CN")}
                      </td>
                      <td className="px-5 py-3">
                        <Link href={`/admin/apps/${app.id}`} className="btn-ghost btn-xs">
                          管理
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (tab === "installs") {
    const versions = await getVersionInsights({ days, appId: selectedAppId, rowLimit: 60 });
    return (
      <div className="w-full">
        <PageHeader title="数据中心" description="按设备当前安装状态统计版本留存，并给出淘汰建议" />
        {tabs}
        <DayChips tab="installs" days={days} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="活跃设备"
            value={versions.activeDevices.toLocaleString("zh-CN")}
            hint={`近 ${versions.days} 天有上报`}
          />
          <MetricCard
            label="当前版本条目"
            value={versions.latestEntries.toLocaleString("zh-CN")}
            hint="设备 × 应用"
          />
          <MetricCard
            label="历史版本条目"
            value={versions.staleEntries.toLocaleString("zh-CN")}
            hint="可推动升级"
          />
          <MetricCard
            label="建议淘汰"
            value={versions.rows.filter((row) => row.suggestRetire).length.toLocaleString("zh-CN")}
            hint="占比低于 2% 且发布超 30 天"
          />
        </div>

        <section className="table-shell mt-6 overflow-hidden">
          <div className="border-b border-hairline px-5 py-4">
            <h2 className="text-sm font-semibold">版本明细</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              最多展示 60 行；淘汰建议依据非当前版本、占比低于 2%、发布超过 30 天
            </p>
          </div>

          {versions.rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-ink-muted">还没有版本上报数据。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-parchment/80 text-[11px] text-ink-muted">
                  <tr className="border-b border-hairline">
                    <th className="px-5 py-2.5 font-medium">应用</th>
                    <th className="px-4 py-2.5 font-medium">版本</th>
                    <th className="px-4 py-2.5 text-right font-medium">设备</th>
                    <th className="px-4 py-2.5 text-right font-medium">占比</th>
                    <th className="px-5 py-2.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {versions.rows.map((row) => (
                    <tr key={`${row.appId}-${row.versionCode}`}>
                      <td className="max-w-[200px] truncate px-5 py-3">{row.appName}</td>
                      <td className="px-4 py-3 tabular-nums">{row.versionName}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {row.devices.toLocaleString("zh-CN")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.share}%</td>
                      <td className="px-5 py-3">
                        {row.isCurrent ? (
                          <span className="chip">当前版本</span>
                        ) : row.suggestRetire ? (
                          <span className="chip text-[var(--claude-coral-active)]">建议淘汰</span>
                        ) : (
                          <span className="text-[12px] text-ink-muted">历史版本</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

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
      <PageHeader title="数据中心" description="页面流量、下载来源、安装构成与设备分布" />
      {tabs}

      <AnalyticsDashboard
        data={analytics}
        versions={versions}
        appHrefBase="/admin/apps"
        rangeBasePath="/admin/data"
        preset={range.preset}
        apps={apps.map((app) => ({ id: app.id, name: app.name }))}
        selectedAppId={selectedAppId}
      />

      <section className="mt-6">
        <h2 className="text-sm font-semibold">应用规模</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="应用总数"
            value={stats.appTotal.toLocaleString("zh-CN")}
            hint={stats.sectionCounts.map((item) => `${item.name} ${item.count}`).join(" · ") || "按分区统计"}
          />
          <MetricCard
            label="已发布应用"
            value={stats.publishedCount.toLocaleString("zh-CN")}
            hint="至少有一个正式版本"
          />
          <MetricCard
            label="版本总数"
            value={stats.releaseTotal.toLocaleString("zh-CN")}
            hint="包含草稿与已归档"
          />
          <MetricCard
            label="累计下载"
            value={stats.totalDownloads.toLocaleString("zh-CN")}
            hint="按成功响应计数"
          />
        </div>
      </section>
    </div>
  );
}

/**
 * 数据中心页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminDataPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-parchment" />
          <div className="h-9 w-64 rounded-[8px] bg-parchment" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[104px] rounded-[12px] bg-parchment" />
            ))}
          </div>
          <div className="h-64 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <DataContent searchParams={searchParams} />
    </Suspense>
  );
}
