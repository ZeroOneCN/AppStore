"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

/** 星期表头，按周一开始排列 */
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

/** 当前编辑的端点 */
type ActiveField = "start" | "end";

/**
 * 解析 YYYY-MM-DD 为本地日期。
 * @param value 日期文本
 * @returns 日期对象，非法时返回 null
 */
function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * 格式化为 YYYY-MM-DD。
 * @param date 日期对象
 * @returns 日期文本
 */
function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * 判断两个日期是否为同一天。
 * @param a 日期
 * @param b 日期
 * @returns 相同返回 true
 */
function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * 生成月份网格，周一为每周第一天，空位补 null。
 * @param view 当前展示月份中的任意一天
 * @returns 日期网格
 */
function buildMonthCells(view: Date): Array<Date | null> {
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(new Date(view.getFullYear(), view.getMonth(), day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/**
 * 自定义日期范围选择器：点击打开独立日历面板，不使用浏览器原生日期控件。
 * @param props.start 当前开始日期
 * @param props.end 当前结束日期
 * @param props.basePath 查询跳转的基础路径
 * @returns 日期范围选择器
 */
export function DateRangePicker({
  start,
  end,
  basePath,
}: {
  start: string;
  end: string;
  basePath: string;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<ActiveField | null>(null);
  const [draftStart, setDraftStart] = useState(start);
  const [draftEnd, setDraftEnd] = useState(end);
  const [view, setView] = useState(() => parseDate(start) ?? new Date());

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const cells = useMemo(() => buildMonthCells(view), [view]);
  const selectedStart = parseDate(draftStart);
  const selectedEnd = parseDate(draftEnd);

  // 点击面板外部或按 Esc 关闭
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setActive(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active]);

  /**
   * 切换展示月份。
   * @param delta 偏移月数
   * @returns 无
   */
  function shiftMonth(delta: number): void {
    setView((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  /**
   * 打开某个端点的日历面板，并把视图定位到已选月份。
   * @param field 端点
   * @returns 无
   */
  function openPanel(field: ActiveField): void {
    const anchor = parseDate(field === "start" ? draftStart : draftEnd);
    if (anchor) setView(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    setActive(field === active ? null : field);
  }

  /**
   * 选择某一天：先选开始，再自动切换选择结束日期。
   * @param date 目标日期
   * @returns 无
   */
  function selectDate(date: Date): void {
    if (active === "start") {
      setDraftStart(formatDate(date));
      if (draftEnd && date > (parseDate(draftEnd) ?? date)) setDraftEnd(formatDate(date));
      setActive("end");
      return;
    }
    if (active === "end") {
      if (selectedStart && date < selectedStart) {
        // 结束早于开始时自动对调，避免无效区间
        setDraftStart(formatDate(date));
        setDraftEnd(formatDate(selectedStart));
      } else {
        setDraftEnd(formatDate(date));
      }
      setActive(null);
    }
  }

  /**
   * 应用自定义范围并跳转。
   * @returns 无
   */
  function applyRange(): void {
    if (!selectedStart || !selectedEnd) return;
    const query = new URLSearchParams({ start: draftStart, end: draftEnd });
    setActive(null);
    router.push(`${basePath}?${query.toString()}`);
  }

  /**
   * 清除自定义范围，回到默认统计区间。
   * @returns 无
   */
  function clearRange(): void {
    setActive(null);
    router.push(basePath);
  }

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => openPanel("start")}
        aria-label="选择开始日期"
        aria-expanded={active === "start"}
        className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-sm transition ${
          active === "start"
            ? "border-brand/50 bg-white text-neutral-900 ring-4 ring-brand/10"
            : "border-black/10 bg-white text-neutral-700 hover:border-brand/30"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-neutral-400" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 6h16v14H4V6Zm4-3v3m8-3v3M4 11h16" />
        </svg>
        {draftStart || "开始日期"}
      </button>
      <span className="text-sm text-neutral-400">至</span>
      <button
        type="button"
        onClick={() => openPanel("end")}
        aria-label="选择结束日期"
        aria-expanded={active === "end"}
        className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-sm transition ${
          active === "end"
            ? "border-brand/50 bg-white text-neutral-900 ring-4 ring-brand/10"
            : "border-black/10 bg-white text-neutral-700 hover:border-brand/30"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-neutral-400" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 6h16v14H4V6Zm4-3v3m8-3v3M4 11h16" />
        </svg>
        {draftEnd || "结束日期"}
      </button>
      <button
        type="button"
        onClick={applyRange}
        disabled={!selectedStart || !selectedEnd}
        className="h-10 rounded-xl bg-brand px-4 text-sm font-medium text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-50"
      >
        查询
      </button>
      <button
        type="button"
        onClick={clearRange}
        className="text-sm text-neutral-400 transition hover:text-neutral-700"
      >
        清除
      </button>

      {active ? (
        <div
          className="absolute right-0 top-full z-40 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-black/[0.07] bg-white p-4 shadow-[0_30px_70px_-34px_rgba(10,22,60,0.5)]"
          role="dialog"
          aria-label="选择统计日期范围"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="上个月"
              className="grid h-8 w-8 place-items-center rounded-lg text-neutral-500 transition hover:bg-black/[0.05] hover:text-neutral-900"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>
            <p className="text-sm font-semibold tabular-nums">
              {view.getFullYear()} 年 {view.getMonth() + 1} 月
            </p>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="下个月"
              className="grid h-8 w-8 place-items-center rounded-lg text-neutral-500 transition hover:bg-black/[0.05] hover:text-neutral-900"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((day) => (
              <span key={day} className="py-1 text-xs text-neutral-400">
                {day}
              </span>
            ))}
            {cells.map((date, index) => {
              if (!date) return <span key={`empty-${index}`} />;
              const disabled = date > today;
              const isStart = selectedStart ? isSameDay(date, selectedStart) : false;
              const isEnd = selectedEnd ? isSameDay(date, selectedEnd) : false;
              const inRange =
                selectedStart && selectedEnd
                  ? date > selectedStart && date < selectedEnd
                  : false;
              const isToday = isSameDay(date, today);

              return (
                <button
                  key={formatDate(date)}
                  type="button"
                  disabled={disabled}
                  onClick={() => selectDate(date)}
                  className={`grid h-9 place-items-center rounded-lg text-sm tabular-nums transition ${
                    isStart || isEnd
                      ? "bg-brand font-medium text-white"
                      : inRange
                        ? "bg-brand/10 text-brand-deep"
                        : disabled
                          ? "cursor-not-allowed text-neutral-300"
                          : "text-neutral-700 hover:bg-black/[0.05]"
                  } ${isToday && !isStart && !isEnd ? "ring-1 ring-brand/40" : ""}`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-black/[0.06] pt-3 text-xs text-neutral-500">
            <span>
              {active === "start" ? "请选择开始日期" : "请选择结束日期"}
            </span>
            <button
              type="button"
              onClick={() => setActive(null)}
              className="text-sm font-medium text-brand transition hover:text-brand-deep"
            >
              完成
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
