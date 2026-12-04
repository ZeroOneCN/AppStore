"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { AppFilterSelect } from "@/components/analytics/app-filter-select";
import { DateRangePicker } from "@/components/ui/date-range-picker";

/** 可选统计范围 */
const RANGES = [
  { days: 7, label: "7 天" },
  { days: 30, label: "30 天" },
  { days: 90, label: "90 天" },
  { days: 365, label: "1 年" },
];

/**
 * 统计筛选条：预设区间、应用筛选与自定义日期。
 * 所有跳转都保留当前路径已有的查询参数（页签等），避免切换后跳回默认页。
 * @param props.apps 可筛选应用
 * @param props.selectedAppId 当前应用
 * @param props.preset 当前预设天数，自定义区间为 null
 * @param props.start 自定义开始日期
 * @param props.end 自定义结束日期
 * @param props.caption 区间说明
 * @returns 筛选条
 */
export function AnalyticsFilters({
  apps,
  selectedAppId,
  preset,
  start,
  end,
  caption,
}: {
  apps: { id: string; name: string }[];
  selectedAppId: string | null;
  preset: number | null;
  start: string;
  end: string;
  caption: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /**
   * 生成预设区间链接：移除自定义起止，保留页签与应用筛选。
   * @param days 预设天数
   * @returns 链接地址
   */
  function rangeHref(days: number): string {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("start");
    next.delete("end");
    next.set("days", String(days));
    return `${pathname}?${next.toString()}`;
  }

  return (
    <section className="console-panel console-panel--flow">
      <div className="console-toolbar">
        <span className="shrink-0 text-[12px] text-ink-muted">统计范围</span>
        <div className="segmented">
          {RANGES.map((range) => (
            <Link
              key={range.days}
              href={rangeHref(range.days)}
              aria-current={preset === range.days ? "true" : undefined}
              className={`segmented-item ${
                preset === range.days ? "bg-[var(--claude-strong)] font-medium text-ink" : ""
              }`}
            >
              {range.label}
            </Link>
          ))}
        </div>

        <div className="console-toolbar__spacer" />

        {apps.length > 0 ? <AppFilterSelect apps={apps} value={selectedAppId ?? ""} /> : null}

        <DateRangePicker key={`${start}-${end}`} start={start} end={end} basePath={pathname} />
      </div>

      <p className="border-t border-hairline px-5 py-2.5 text-[12px] leading-5 text-ink-muted">
        {caption}
      </p>
    </section>
  );
}
