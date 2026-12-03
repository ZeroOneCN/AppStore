import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { formatBytes } from "@/lib/format";
import { requireAdminPage } from "@/server/http/guards";
import { getTrafficStats, type TrafficStats } from "@/server/services/traffic.service";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 可选统计范围 */
const RANGE_OPTIONS = [
  { days: 7, label: "近 7 天" },
  { days: 30, label: "近 30 天" },
  { days: 90, label: "近 90 天" },
];

/**
 * 读取统计天数，非法值回退到 30 天。
 * @param params 查询参数
 * @returns 统计天数
 */
function readDays(params: Record<string, string | string[] | undefined>): number {
  const raw = Array.isArray(params.days) ? params.days[0] : params.days;
  const days = Number(raw);
  return RANGE_OPTIONS.some((option) => option.days === days) ? days : 30;
}

/**
 * 流量指标卡片。
 * @param props.label 指标名称
 * @param props.value 指标值
 * @param props.hint 补充说明
 * @returns 统计卡片
 */
function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>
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
        {/* Y 轴刻度：0 / 中值 / 峰值，柱高可直接读数 */}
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
                  style={{ height: `${Math.max((point.bytes / maxBytes) * 100, point.bytes > 0 ? 2 : 0)}%` }}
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
        <p className="mt-0.5 text-xs text-ink-muted">
          按区间内下载流量排序，最多展示 10 个应用
        </p>
      </div>

      {stats.apps.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted">
          该区间内还没有下载流量。
        </p>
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
 * 流量统计数据区。
 * @param props.searchParams 查询参数
 * @returns 流量概览、趋势与排行
 */
async function TrafficContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  await requireAdminPage("/admin/traffic");

  const days = readDays(await searchParams);
  const stats = await getTrafficStats(days);

  return (
    <div className="w-full">
      <PageHeader
        title="流量统计"
        description="下载、安装与更新产生的网络流量，按安装包实际体积统计"
      />

      <div className="flex flex-wrap items-center gap-2">
        {RANGE_OPTIONS.map((option) => (
          <Link
            key={option.days}
            href={`/admin/traffic?days=${option.days}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              option.days === days
                ? "bg-brand text-white"
                : "bg-parchment text-ink-muted hover:bg-[#e7e7e9] hover:text-ink"
            }`}
          >
            {option.label}
          </Link>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
        <MetricCard
          label="今日流量"
          value={formatBytes(stats.todayBytes)}
          hint="北京时间今日 00:00 起"
        />
        <MetricCard
          label="本月流量"
          value={formatBytes(stats.monthBytes)}
          hint="本月 1 日起累计"
        />
        <MetricCard
          label="平均单次下载"
          value={formatBytes(stats.averageBytes)}
          hint="区间总流量 ÷ 下载次数"
        />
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
        流量按安装包实际体积 × 完整下载次数统计；仅从头开始的下载计入，断点续传的补传不重复计数。历史下载数据已按对应版本体积回填。
      </p>
    </div>
  );
}

/**
 * 后台流量统计页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminTrafficPage({ searchParams }: { searchParams: SearchParams }) {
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
      <TrafficContent searchParams={searchParams} />
    </Suspense>
  );
}
