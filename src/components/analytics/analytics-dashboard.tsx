import { AnalyticsFilters } from "@/components/analytics/analytics-filters";
import {
  ExpandableAppRanking,
  ExpandableBreakdown,
  ExpandableDeviceTable,
  ExpandableVersionCard,
} from "@/components/analytics/analytics-expandable";
import type {
  AnalyticsOverview,
  AnalyticsPoint,
  DeveloperAnalyticsScope,
} from "@/server/services/analytics.service";
import type { VersionInsights } from "@/server/services/device-version.service";

/**
 * 指标卡片。
 * @param props.label 指标名
 * @param props.value 主数值
 * @param props.hint 辅助说明
 * @param props.tone 强调色
 * @returns 指标卡片
 */
function MetricCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "default" | "brand";
}) {
  return (
    <div className="console-metric">
      <p className="console-metric__label">{label}</p>
      <p
        className="console-metric__value"
        style={tone === "brand" ? { color: "var(--claude-coral-active)" } : undefined}
      >
        {value.toLocaleString("zh-CN")}
      </p>
      <p className="console-metric__hint">{hint}</p>
    </div>
  );
}

/**
 * 趋势柱状图：按天展示 PV 与下载量。
 * @param props.series 单日数据
 * @returns 图表
 */
function TrendChart({ series }: { series: AnalyticsPoint[] }) {
  const max = Math.max(1, ...series.map((point) => Math.max(point.pv, point.downloads)));
  const labelStep = series.length <= 14 ? 1 : Math.ceil(series.length / 10);

  return (
    <div>
      <div className="flex gap-2">
        {/* Y 轴刻度：0 / 中值 / 最大值，避免柱子无法读数 */}
        <div className="flex h-36 w-8 shrink-0 flex-col justify-between pb-0.5 text-right text-[9px] leading-none text-ink-muted tabular-nums">
          <span>{max}</span>
          <span>{Math.round(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-hairline/70" />
            <span className="border-t border-hairline/50" />
            <span className="border-t border-hairline/70" />
          </div>
          <div className="relative flex h-36 items-end gap-[3px]">
            {series.map((point) => (
              <div
                key={point.date}
                className="group flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]"
                title={`${point.label} · PV ${point.pv} · UV ${point.uv} · 下载 ${point.downloads}`}
              >
                <span
                  className="w-full max-w-[7px] rounded-t bg-brand/75 transition group-hover:bg-brand"
                  style={{ height: `${Math.max(2, (point.pv / max) * 100)}%` }}
                />
                <span
                  className="w-full max-w-[7px] rounded-t bg-emerald-500/70 transition group-hover:bg-emerald-500"
                  style={{ height: `${Math.max(2, (point.downloads / max) * 100)}%` }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex gap-[3px] pl-10">
        {series.map((point, index) => (
          <span
            key={point.date}
            className="min-w-0 flex-1 text-center text-[10px] text-ink-muted"
          >
            {index % labelStep === 0 ? point.label : ""}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-4 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-brand/75" />
          PV
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-500/70" />
          下载
        </span>
      </div>
    </div>
  );
}

/**
 * 安装构成卡片：首次安装与更新安装的占比。
 * @param props.overview 概览数据
 * @returns 安装构成
 */
function InstallSplit({ overview }: { overview: AnalyticsOverview }) {
  const { newInstalls, updates, uniqueDevices } = overview.totals;
  const total = newInstalls + updates;
  const installPercent = total === 0 ? 0 : Math.round((newInstalls / total) * 100);

  return (
    <section className="console-panel flex flex-col">
      <div className="console-panel__head">
        <h2>安装构成</h2>
      </div>
      <div className="console-panel__body flex flex-1 flex-col">
      {total === 0 ? (
        <p className="my-auto py-6 text-center text-xs text-ink-muted">
          暂无安装上报，接入上报接口后可在设备安装时累计
        </p>
      ) : (
        <>
          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <p className="text-2xl font-semibold tabular-nums">{total}</p>
              <p className="mt-1 text-[11px] text-ink-muted">安装上报总数</p>
            </div>
            <p className="text-xs text-ink-muted">
              独立设备 <span className="font-medium text-ink">{uniqueDevices}</span>
            </p>
          </div>
          <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-parchment">
            <div className="h-full bg-brand" style={{ width: `${installPercent}%` }} />
            <div className="h-full bg-[#e8b93f]" style={{ width: `${100 - installPercent}%` }} />
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-ink">
                <span className="h-2 w-2 rounded-sm bg-brand" />
                首次安装
              </span>
              <span className="tabular-nums text-ink-muted">{newInstalls}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-ink">
                <span className="h-2 w-2 rounded-sm bg-[#e8b93f]" />
                更新安装
              </span>
              <span className="tabular-nums text-ink-muted">{updates}</span>
            </div>
          </div>
        </>
      )}
      </div>
    </section>
  );
}

/**
 * 统计仪表盘：KPI、趋势、安装构成、渠道与设备分布、版本分布、应用排行。
 * @param props.data 概览数据
 * @param props.versions 版本分布数据
 * @param props.appHrefBase 应用详情链接前缀，如 /admin/apps
 * @param props.preset 当前预设天数，自定义区间为 null
 * @param props.apps 可筛选的应用
 * @param props.selectedAppId 当前筛选的应用 ID
 * @param props.scope 开发者数据口径，仅开发者统计页传入
 * @returns 仪表盘
 */
export function AnalyticsDashboard({
  data,
  versions,
  appHrefBase,
  preset,
  apps,
  selectedAppId,
  scope,
}: {
  data: AnalyticsOverview;
  versions: VersionInsights;
  appHrefBase: string;
  preset: number | null;
  apps: { id: string; name: string }[];
  selectedAppId: string | null;
  scope?: DeveloperAnalyticsScope;
}) {
  const granularityLabel =
    data.granularity === "day" ? "按天" : data.granularity === "week" ? "按周" : "按月";
  const downloadRate =
    data.totals.pv > 0 ? (data.totals.downloads / data.totals.pv) * 100 : null;
  const installRate =
    data.totals.downloads > 0 ? (data.totals.installs / data.totals.downloads) * 100 : null;
  const scopeHint = data.appScope
    ? `统计范围：归属 ${data.appScope.owned} 个应用 · 协作 ${data.appScope.collaborator} 个应用`
    : "";

  return (
    <div className="space-y-4">
      <AnalyticsFilters
        apps={apps}
        selectedAppId={selectedAppId}
        preset={preset}
        start={data.range.start}
        end={data.range.end}
        scope={scope}
        caption={
          (data.hasData
            ? `统计区间：${data.range.start} 至 ${data.range.end}，共 ${data.days} 天（${granularityLabel}汇总）`
            : "数据从页面访问与下载发生后开始累积") + (scopeHint ? `　${scopeHint}` : "")
        }
      />

      <div className="console-metrics">
        <MetricCard label="页面浏览 PV" value={data.totals.pv} hint="公开页面访问次数" tone="brand" />
        <MetricCard label="独立访客 UV" value={data.totals.uv} hint="按访客标识去重" />
        <MetricCard
          label="下载次数"
          value={data.totals.downloads}
          hint={
            downloadRate === null
              ? "安装包成功下载"
              : `下载 / 浏览 ${downloadRate.toFixed(1)}%`
          }
        />
        <MetricCard
          label="安装上报"
          value={data.totals.installs}
          hint={
            installRate === null
              ? `首次 ${data.totals.newInstalls} · 更新 ${data.totals.updates}`
              : `安装 / 下载 ${installRate.toFixed(1)}%`
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="console-panel">
          <div className="console-panel__head">
            <h2>访问与下载趋势</h2>
            <span className="ml-auto text-[11px] text-ink-muted">每日 PV / 下载</span>
          </div>
          <div className="console-panel__body">
            <TrendChart series={data.series} />
          </div>
        </section>
        <InstallSplit overview={data} />
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
        <h2 className="text-[13px] font-medium text-ink">受众与来源</h2>
        <span className="text-[11px] text-ink-muted">按区间累计 · 展开可在原位查看全部</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ExpandableBreakdown
          title="流量渠道"
          items={data.channels}
          emptyText="暂无访问记录"
          initialCount={6}
        />
        <ExpandableBreakdown
          title="访问 IP"
          items={data.ips}
          emptyText="暂无 IP 记录"
          initialCount={6}
        />
        <ExpandableBreakdown
          title="安装设备（按设备去重）"
          items={data.devices}
          emptyText="暂无安装上报"
          unit=" 台"
          initialCount={6}
        />
        <ExpandableBreakdown
          title="系统版本"
          items={data.systems}
          emptyText="暂无安装上报"
          unit=" 台"
          initialCount={6}
        />
      </div>
      <p className="console-notice">
        访问 IP 为访客网络出口地址，归属地由 IP 库解析，可能与真实位置存在偏差，仅用于排查异常流量。
        安装设备按硬件 MAC 归并，同一台设备安装多个应用只计一台；Android 10+ 使用系统随机 MAC，
        取不到时回退 ANDROID_ID，后台仅展示掩码形式。
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]">
        <ExpandableDeviceTable devices={data.deviceList} initialCount={10} />
        <ExpandableVersionCard insights={versions} />
      </div>

      <ExpandableAppRanking
        apps={data.topApps}
        appHrefBase={appHrefBase}
        initialCount={8}
      />
    </div>
  );
}
