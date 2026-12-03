import Link from "next/link";
import { AppFilterSelect } from "@/components/analytics/app-filter-select";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import type { AnalyticsBreakdown, AnalyticsOverview, AnalyticsPoint } from "@/server/services/analytics.service";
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
    <div className="surface px-4 py-4">
      <p className="text-xs text-ink-muted">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl ${
          tone === "brand" ? "text-brand" : "text-ink"
        }`}
      >
        {value.toLocaleString("zh-CN")}
      </p>
      <p className="mt-1 text-xs text-ink-muted">{hint}</p>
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
 * 分布列表：名称 + 占比条 + 数量。
 * @param props.title 标题
 * @param props.items 分布数据
 * @param props.emptyText 空状态文案
 * @param props.scrollable 是否限制高度并在卡片内滚动
 * @param props.unit 数量单位，例如「台」「次」
 * @returns 分布卡片
 */
function BreakdownCard({
  title,
  items,
  emptyText,
  scrollable = false,
  unit = "",
}: {
  title: string;
  items: AnalyticsBreakdown[];
  emptyText: string;
  scrollable?: boolean;
  unit?: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <section className="surface p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-6 text-center text-xs text-ink-muted">{emptyText}</p>
      ) : (
        <ul
          className={`mt-4 space-y-3 ${
            scrollable ? "max-h-64 overflow-y-auto pr-1" : ""
          }`}
        >
          {items.map((item) => (
            <li key={item.name}>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0">
                  <span className="block truncate text-ink">{item.name}</span>
                  {item.hint ? (
                    <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                      {item.hint}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 tabular-nums text-ink-muted">
                  {item.count}
                  {unit}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-parchment">
                <div
                  className="h-full rounded-full bg-brand/70"
                  style={{ width: `${Math.max(4, (item.count / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * 最近活跃设备：按设备唯一键（优先 MAC）聚合，同型号多台设备也能区分。
 * @param props.devices 设备明细
 * @returns 设备表格
 */
function DeviceTable({ devices }: { devices: AnalyticsOverview["deviceList"] }) {
  return (
    <section className="surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-3.5">
        <h2 className="text-sm font-semibold">最近活跃设备</h2>
        <span className="text-[11px] text-ink-muted">按 MAC 去重 · 最近 10 台</span>
      </div>
      {devices.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-ink-muted">
          暂无安装上报，客户端上报 MAC 后会在这里按设备聚合
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-xs text-ink-muted">
              <tr className="border-b border-hairline">
                <th className="px-5 py-2 text-left font-medium">设备型号</th>
                <th className="px-3 py-2 text-left font-medium">系统</th>
                <th className="px-3 py-2 text-left font-medium">设备标识</th>
                <th className="px-3 py-2 text-right font-medium">安装次数</th>
                <th className="px-5 py-2 text-right font-medium">最近上报</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr
                  key={`${device.identity}:${device.deviceModel}`}
                  className="border-b border-hairline last:border-0"
                >
                  <td className="max-w-[200px] truncate px-5 py-2.5">{device.deviceModel}</td>
                  <td className="max-w-[180px] truncate px-3 py-2.5 text-ink-muted">{device.osVersion}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-ink-muted">{device.identity}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{device.installs}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums text-ink-muted">{device.lastSeenAt}</td>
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
 * 安装构成卡片：首次安装与更新安装的占比。
 * @param props.overview 概览数据
 * @returns 安装构成
 */
function InstallSplit({ overview }: { overview: AnalyticsOverview }) {
  const { newInstalls, updates, uniqueDevices } = overview.totals;
  const total = newInstalls + updates;
  const installPercent = total === 0 ? 0 : Math.round((newInstalls / total) * 100);

  return (
    <section className="surface flex flex-col p-5">
      <h2 className="text-sm font-semibold">安装构成</h2>
      {total === 0 ? (
        <p className="mt-6 text-center text-xs text-ink-muted">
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
    </section>
  );
}

/**
 * 版本分布卡片：统计各版本当前还有多少设备在用，并给出淘汰与升级建议。
 * @param props.insights 版本分布数据
 * @returns 版本分布卡片
 */
function VersionCard({ insights }: { insights: VersionInsights }) {
  return (
    <section className="surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">版本分布</h2>
        <span className="text-[11px] text-ink-muted">近 {insights.days} 天客户端上报</span>
      </div>

      {!insights.hasData ? (
        <p className="mt-6 text-center text-xs leading-6 text-ink-muted">
          客户端扫描本机已安装版本后会上报，这里显示每个旧版本还有多少设备在用
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-2 rounded-[14px] bg-parchment/60 px-3 py-3 text-center">
            <div>
              <dt className="text-[10px] text-ink-muted">活跃设备</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{insights.activeDevices}</dd>
            </div>
            <div>
              <dt className="text-[10px] text-ink-muted">最新版记录</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-brand">
                {insights.latestEntries}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] text-ink-muted">旧版记录</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{insights.staleEntries}</dd>
            </div>
          </dl>

          <ul className="mt-4 space-y-3">
            {insights.rows.map((row) => (
              <li key={`${row.appId}:${row.versionCode}`}>
                <div className="flex items-start justify-between gap-3 text-xs">
                  <span className="min-w-0">
                    <span className="block truncate">
                      <span className="text-ink">{row.appName}</span>
                      <span className="ml-1.5 text-ink-muted">v{row.versionName}</span>
                      {row.suggestRetire ? (
                        <span className="ml-1.5 rounded-full bg-[#fdf2f1] px-1.5 py-0.5 text-[10px] text-[#c0392b]">
                          建议淘汰
                        </span>
                      ) : row.isCurrent ? (
                        <span className="ml-1.5 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand">
                          最新
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-ink-muted">
                      占比 {row.share}% · 版本号 {row.versionCode}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-ink-muted">{row.devices} 台</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-parchment">
                  <div
                    className={`h-full rounded-full ${
                      row.suggestRetire ? "bg-[#c0392b]/60" : row.isCurrent ? "bg-brand/70" : "bg-[#e8b93f]"
                    }`}
                    style={{ width: `${Math.max(4, row.share)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>

          {insights.apps.length > 0 ? (
            <div className="mt-5 border-t border-hairline pt-4">
              <p className="text-xs font-medium">升级覆盖</p>
              <ul className="mt-2 space-y-1.5">
                {insights.apps.map((app) => (
                  <li key={app.appId} className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="min-w-0 truncate text-ink-muted">{app.appName}</span>
                    <span className="shrink-0 tabular-nums text-ink-muted">
                      最新版覆盖 {app.latestShare}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="mt-3 text-[11px] leading-5 text-ink-muted">
            占比低于 2% 且发布超过 30 天的旧版本标记为「建议淘汰」，清理前请确认没有强制回滚需求。
          </p>
        </>
      )}
    </section>
  );
}

/**
 * 统计仪表盘：KPI、趋势、安装构成、渠道与设备分布、版本分布、应用排行。
 * @param props.data 概览数据
 * @param props.versions 版本分布数据
 * @param props.appHrefBase 应用详情链接前缀，如 /admin/apps
 * @param props.rangeBasePath 时间范围切换的基础路径
 * @param props.preset 当前预设天数，自定义区间为 null
 * @param props.apps 可筛选的应用
 * @param props.selectedAppId 当前筛选的应用 ID
 * @returns 仪表盘
 */
export function AnalyticsDashboard({
  data,
  versions,
  appHrefBase,
  rangeBasePath,
  preset,
  apps,
  selectedAppId,
}: {
  data: AnalyticsOverview;
  versions: VersionInsights;
  appHrefBase: string;
  rangeBasePath: string;
  preset: number | null;
  apps: { id: string; name: string }[];
  selectedAppId: string | null;
}) {
  const ranges = [
    { days: 7, label: "7 天" },
    { days: 30, label: "30 天" },
    { days: 90, label: "90 天" },
    { days: 365, label: "1 年" },
  ];
  const granularityLabel =
    data.granularity === "day" ? "按天" : data.granularity === "week" ? "按周" : "按月";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="segmented">
          {ranges.map((range) => (
            <Link
              key={range.days}
              href={`${rangeBasePath}?days=${range.days}`}
              className={`segmented-item ${
                preset === range.days
                  ? "bg-brand text-white"
                  : ""
              }`}
            >
              {range.label}
            </Link>
          ))}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AppFilterSelect apps={apps} value={selectedAppId ?? ""} />

          {/* 自定义日历：不使用浏览器原生日期控件 */}
          <DateRangePicker
            key={`${data.range.start}-${data.range.end}`}
            start={data.range.start}
            end={data.range.end}
            basePath={rangeBasePath}
          />
        </div>
      </div>

      <p className="text-xs text-ink-muted">
        {data.hasData
          ? `统计区间：${data.range.start} 至 ${data.range.end}，共 ${data.days} 天（${granularityLabel}汇总）`
          : "数据从页面访问与下载发生后开始累积"}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="页面浏览 PV" value={data.totals.pv} hint="公开页面访问次数" tone="brand" />
        <MetricCard label="独立访客 UV" value={data.totals.uv} hint="按访客标识去重" />
        <MetricCard label="下载次数" value={data.totals.downloads} hint="安装包成功下载" />
        <MetricCard
          label="安装上报"
          value={data.totals.installs}
          hint={`首次 ${data.totals.newInstalls} · 更新 ${data.totals.updates}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">访问与下载趋势</h2>
            <span className="text-[11px] text-ink-muted">每日 PV / 下载</span>
          </div>
          <div className="mt-4">
            <TrendChart series={data.series} />
          </div>
        </section>
        <InstallSplit overview={data} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <BreakdownCard title="流量渠道" items={data.channels} emptyText="暂无访问记录" />
        <BreakdownCard title="访问 IP" items={data.ips} emptyText="暂无 IP 记录" scrollable />
        <BreakdownCard title="安装设备（按设备去重）" items={data.devices} emptyText="暂无安装上报" unit=" 台" />
        <BreakdownCard title="系统版本" items={data.systems} emptyText="暂无安装上报" unit=" 台" />
      </div>
      <p className="text-xs leading-6 text-ink-muted">
        访问 IP 为访客网络出口地址，归属地由 IP 库解析，可能与真实位置存在偏差，仅用于排查异常流量。
        安装设备按硬件 MAC 归并，同一台设备安装多个应用只计一台；Android 10+ 使用系统随机 MAC，
        取不到时回退 ANDROID_ID，后台仅展示掩码形式。
      </p>

      <DeviceTable devices={data.deviceList} />

      <VersionCard insights={versions} />

      <section className="surface overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
          <h2 className="text-sm font-semibold">应用表现排行</h2>
          <span className="text-[11px] text-ink-muted">PV + 下载 + 安装</span>
        </div>
        {data.topApps.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-muted">
            还没有统计数据，分享应用页面或安装包后会在这里累计
          </p>
        ) : (
          <>
            {/* 手机端改用紧凑卡片行，避免横向滚动表格 */}
            <div className="divide-y divide-hairline md:hidden">
            {data.topApps.map((app) => (
              <Link
                key={app.id}
                href={`${appHrefBase}/${app.id}`}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-parchment"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{app.name}</p>
                  <p className="truncate text-[11px] text-ink-muted">/{app.slug}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-[10px] text-ink-muted">
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.pv}
                    </span>
                    PV
                  </span>
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.downloads}
                    </span>
                    下载
                  </span>
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.installs}
                    </span>
                    安装
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {/* 表格直接铺在外层卡片里：table-shell 会再套一层圆角描边与灰底表头，形成双重卡片 */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-xs text-ink-muted">
                <tr className="border-b border-hairline">
                  <th className="px-5 py-2 text-left font-medium">应用</th>
                  <th className="px-3 py-2 text-right font-medium">PV</th>
                  <th className="px-3 py-2 text-right font-medium">下载</th>
                  <th className="px-3 py-2 text-right font-medium">安装</th>
                </tr>
              </thead>
              <tbody>
                {data.topApps.map((app) => (
                  <tr key={app.id} className="border-b border-hairline last:border-0">
                    <td className="px-5 py-2.5">
                      <Link href={`${appHrefBase}/${app.id}`} className="font-medium transition hover:text-brand">
                        {app.name}
                      </Link>
                      <span className="ml-2 text-xs text-ink-muted">/{app.slug}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{app.pv}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{app.downloads}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{app.installs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
