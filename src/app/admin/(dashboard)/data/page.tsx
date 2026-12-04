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

/** 数据中心页签：概览承载全部受众明细，流量单独成页 */
type DataTab = "overview" | "traffic";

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
  return readParam(params, "tab") === "traffic" ? "traffic" : "overview";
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
 * 读取时间范围：自定义起止优先，否则取预设天数。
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
  const days = readDays(params);
  return { days, preset: days };
}

/** 指标单元 */
function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="console-metric">
      <p className="console-metric__label">{label}</p>
      <p className="console-metric__value">{value}</p>
      <p className="console-metric__hint">{hint}</p>
    </div>
  );
}

/**
 * 流量页区间筛选条。
 * @param props.days 当前天数
 * @param props.options 可选天数
 * @returns 筛选条
 */
function DataToolbar({ days, options }: { days: number; options: number[] }) {
  /**
   * 生成流量页的时间范围链接。
   * @param day 目标天数
   * @returns 链接地址
   */
  function hrefFor(day: number): string {
    return `/admin/data?tab=traffic&days=${day}`;
  }

  return (
    <section className="console-panel mb-5">
      <div className="console-toolbar">
        <span className="shrink-0 text-[12px] text-ink-muted">统计范围</span>
        <div className="segmented">
          {options.map((day) => (
            <Link
              key={day}
              href={hrefFor(day)}
              aria-current={day === days ? "true" : undefined}
              className={`segmented-item ${
                day === days ? "bg-[var(--claude-strong)] font-medium text-ink" : ""
              }`}
            >
              近 {day} 天
            </Link>
          ))}
        </div>

      </div>
    </section>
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
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>每日流量</h2>
        <span className="ml-auto text-[11px] text-ink-muted">按北京时间自然日汇总</span>
      </div>
      <div className="console-panel__body">
        <p className="text-[12px] text-ink-muted">
          峰值 {formatBytes(maxBytes)} · 共 {stats.daily.length} 天
        </p>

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
                    className="w-full rounded-t-[3px] bg-[var(--claude-coral)]/75 transition group-hover:bg-[var(--claude-coral)]"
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
      </div>
    </section>
  );
}

/**
 * 流量区间摘要：今日、本月、均值与覆盖应用。
 * @param props.stats 流量统计结果
 * @returns 摘要面板
 */
function TrafficSummary({ stats }: { stats: TrafficStats }) {
  const rows = [
    { label: "今日流量", value: formatBytes(stats.todayBytes), hint: "北京时间今日 00:00 起" },
    { label: "本月流量", value: formatBytes(stats.monthBytes), hint: "本月 1 日起累计" },
    { label: "平均单次下载", value: formatBytes(stats.averageBytes), hint: "区间总流量 ÷ 下载次数" },
    {
      label: "覆盖应用",
      value: `${stats.apps.length} 个`,
      hint: "区间内有下载流量的应用",
    },
  ];

  return (
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>区间摘要</h2>
      </div>
      <ul className="console-list">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="console-list__main">
              <b>{row.label}</b>
              <span>{row.hint}</span>
            </div>
            <span className="shrink-0 font-[family-name:var(--claude-serif)] text-[19px] tabular-nums text-ink">
              {row.value}
            </span>
          </li>
        ))}
      </ul>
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
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>应用流量排行</h2>
        <span className="ml-auto text-[11px] text-ink-muted">按区间下载流量排序 · 最多 10 个</span>
      </div>

      {stats.apps.length === 0 ? (
        <p className="px-5 py-12 text-center text-[13px] text-ink-muted">该区间内还没有下载流量。</p>
      ) : (
        <div className="console-table-wrap">
          <table className="console-table">
            <thead>
              <tr>
                <th>应用</th>
                <th className="is-right">下载次数</th>
                <th className="is-right">流量</th>
                <th>占比</th>
              </tr>
            </thead>
            <tbody>
              {stats.apps.map((item) => (
                <tr key={item.appId}>
                  <td className="max-w-[260px] truncate">{item.name}</td>
                  <td className="is-right">{item.downloads.toLocaleString("zh-CN")}</td>
                  <td className="is-right">{formatBytes(item.bytes)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--claude-strong)]">
                        <div
                          className="h-full rounded-full bg-[var(--claude-coral)]"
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
  const appOptions = apps.map((app) => ({ id: app.id, name: app.name }));

  /**
   * 生成保留筛选条件的页签链接。
   * @param target 目标页签
   * @returns 链接地址
   */
  function tabHref(target: DataTab): string {
    const next = new URLSearchParams();
    if (target !== "overview") next.set("tab", target);
    next.set("days", String(days));
    if (selectedAppId) next.set("app", selectedAppId);
    if (target === "overview" && range.start && range.end) {
      next.set("start", range.start);
      next.set("end", range.end);
    }
    return `/admin/data?${next.toString()}`;
  }

  const tabs = (
    <ConsoleTabs
      items={[
        { href: tabHref("overview"), label: "数据概览", active: tab === "overview" },
        { href: tabHref("traffic"), label: "流量分析", active: tab === "traffic" },
      ]}
    />
  );

  if (tab === "traffic") {
    // 流量聚合只支持 7/30/90 天，避免出现无选中项的筛选条
    const trafficDays = [7, 30, 90].includes(days) ? days : 30;
    const stats = await getTrafficStats(trafficDays);
    return (
      <div className="w-full">
        <PageHeader
          eyebrow="数据"
          title="数据中心"
          description="页面流量、下载来源、安装构成与设备分布；流量按安装包实际体积统计"
        />
        {tabs}
        <DataToolbar days={trafficDays} options={[7, 30, 90]} />

        <div className="console-metrics">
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

        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.85fr)]">
          <TrafficChart stats={stats} />
          <TrafficSummary stats={stats} />
        </div>

        <div className="mt-5">
          <TrafficRanking stats={stats} />
        </div>
        <p className="mt-4 text-[11px] leading-5 text-ink-muted">
          流量按安装包实际体积 × 完整下载次数统计；仅从头开始的下载计入，断点续传的补传不重复计数。
        </p>
      </div>
    );
  }

  const [analytics, stats, versions] = await Promise.all([
    getAnalyticsOverview({
      days: range.days,
      start: range.start,
      end: range.end,
      appId: selectedAppId,
      detail: true,
    }),
    getAdminStats(),
    getVersionInsights({ days: range.days, appId: selectedAppId, rowLimit: 60 }),
  ]);

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="数据"
        title="数据中心"
        description="页面流量、下载来源、安装构成与设备分布"
      />
      {tabs}

      <AnalyticsDashboard
        data={analytics}
        versions={versions}
        appHrefBase="/admin/apps"
        preset={range.preset}
        apps={appOptions}
        selectedAppId={selectedAppId}
      />

      <section className="console-panel mt-6">
        <div className="console-panel__head">
          <h2>应用规模</h2>
          <span className="ml-auto text-[11px] text-ink-muted">与统计区间无关的存量数据</span>
        </div>
        <div className="px-5">
          <div className="console-metrics">
            <MetricCard
              label="应用总数"
              value={stats.appTotal.toLocaleString("zh-CN")}
              hint={
                stats.sectionCounts.map((item) => `${item.name} ${item.count}`).join(" · ") ||
                "按分区统计"
              }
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
          <div className="h-10 w-40 rounded-[11px] bg-parchment" />
          <div className="h-9 w-64 rounded-[8px] bg-parchment" />
          <div className="h-12 rounded-[12px] bg-parchment" />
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
      <DataContent searchParams={searchParams} />
    </Suspense>
  );
}
