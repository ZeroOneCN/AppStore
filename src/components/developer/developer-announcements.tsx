"use client";

import { useEffect, useState } from "react";
import type { DeveloperAnnouncementItem } from "@/lib/announcements";

/**
 * 格式化时间。
 * @param value ISO 时间
 * @returns 本地日期
 */
function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 开发者后台公告条：按跑马灯、轮播卡片或普通横幅展示，并支持标记已读。
 * @param props.items 当前开发者可见的公告
 * @returns 公告区域
 */
export function DeveloperAnnouncements({ items: initialItems }: { items: DeveloperAnnouncementItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [carouselIndex, setCarouselIndex] = useState(0);

  const marqueeItems = items.filter((item) => item.style === "MARQUEE");
  const carouselItems = items.filter((item) => item.style === "CAROUSEL");
  const cardItems = items.filter((item) => item.style === "CARD");
  const unreadCount = items.filter((item) => !item.readAt).length;
  const selected = items.find((item) => item.id === selectedId) ?? null;
  // 内容较短时不滚动也不重复，避免宽屏下出现两遍相同标题
  const marqueeShouldScroll =
    marqueeItems.length > 1 || marqueeItems.some((item) => item.title.length > 24);

  useEffect(() => {
    if (carouselItems.length < 2) return;
    const timer = setInterval(() => {
      setCarouselIndex((index) => (index + 1) % carouselItems.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [carouselItems.length]);

  /** 轮播下标取模，避免公告数量变化后越界 */
  const safeCarouselIndex =
    carouselItems.length > 0 ? carouselIndex % carouselItems.length : 0;

  /**
   * 标记公告已读。
   * @param id 公告 ID
   * @returns 无
   */
  async function markRead(id: string): Promise<void> {
    setReadingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/dev/announcements/${id}/read`, { method: "POST" });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const text =
          payload && typeof payload === "object" && "error" in payload
            ? String((payload as { error?: { message?: string } }).error?.message ?? "标记失败")
            : "标记失败";
        setError(text);
        return;
      }
      const readAt =
        payload && typeof payload === "object" && "readAt" in payload
          ? String((payload as { readAt?: string }).readAt ?? new Date().toISOString())
          : new Date().toISOString();
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, readAt } : item)),
      );
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setReadingId(null);
    }
  }

  if (items.length === 0) return null;

  return (
    <>
      <div className="mb-5 space-y-2.5">
        {marqueeItems.length > 0 ? (
          <div className="flex items-center gap-3 overflow-hidden rounded-2xl border border-brand/15 bg-brand/[0.06] px-3 py-2 dark:border-brand/25 dark:bg-brand/10">
            <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-[10px] font-medium text-white">
              公告
            </span>
            <div className="relative min-w-0 flex-1 overflow-hidden">
              <div
                className={
                  marqueeShouldScroll
                    ? "announcement-marquee gap-8"
                    : "flex flex-wrap gap-x-6 gap-y-1"
                }
              >
                {(marqueeShouldScroll ? [...marqueeItems, ...marqueeItems] : marqueeItems).map((item, index) => (
                  <button
                    key={`${item.id}-${index}`}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="inline-flex items-center gap-2 text-[12px] whitespace-nowrap text-neutral-700 transition hover:text-brand dark:text-neutral-200"
                  >
                    {!item.readAt ? <span className="size-1.5 rounded-full bg-brand" /> : null}
                    {item.title}
                    <span className="text-neutral-400">·</span>
                  </button>
                ))}
              </div>
            </div>
            <span className="shrink-0 text-[10px] text-neutral-400">
              {unreadCount > 0 ? `${unreadCount} 条未读` : "全部已读"}
            </span>
          </div>
        ) : null}

        {carouselItems.length > 0 ? (
          <div className="surface overflow-hidden">
            <div className="flex items-start gap-3 p-4">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13px] font-semibold">
                    {carouselItems[safeCarouselIndex]?.title ?? "公告"}
                  </p>
                  {!carouselItems[safeCarouselIndex]?.readAt ? (
                    <span className="shrink-0 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                      未读
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] leading-5 text-neutral-500 dark:text-neutral-400">
                  {carouselItems[safeCarouselIndex]?.content || "点击查看公告详情"}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {carouselItems.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-label={`查看第 ${index + 1} 条公告`}
                        onClick={() => setCarouselIndex(index)}
                        className={`h-1.5 rounded-full transition-all ${
                          index === safeCarouselIndex
                            ? "w-4 bg-brand"
                            : "w-1.5 bg-black/15 dark:bg-white/20"
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(carouselItems[safeCarouselIndex]?.id ?? null)}
                    className="text-[11px] font-medium text-brand transition hover:text-brand-deep"
                  >
                    查看详情 →
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {cardItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedId(item.id)}
            className="surface flex w-full items-start gap-3 p-3.5 text-left transition hover:border-brand/25"
          >
            <span className="mt-0.5 size-2 shrink-0 rounded-full bg-brand" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-[13px] font-medium">{item.title}</span>
                {!item.readAt ? (
                  <span className="shrink-0 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                    未读
                  </span>
                ) : null}
              </span>
              <span className="mt-1 line-clamp-1 block text-[11px] text-neutral-500 dark:text-neutral-400">
                {item.content || "点击查看公告详情"}
              </span>
            </span>
            <span className="shrink-0 text-[10px] text-neutral-400">{formatDate(item.createdAt)}</span>
          </button>
        ))}
      </div>

      {selected ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="公告详情"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] dark:bg-[#1c1c1e]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-neutral-400">{formatDate(selected.createdAt)}</p>
                <h2 className="mt-1 text-[17px] font-semibold">{selected.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="关闭"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-black/[0.05] text-neutral-500 transition hover:bg-black/[0.08] dark:bg-white/10 dark:text-neutral-300"
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <p className="mt-4 text-[13px] leading-7 whitespace-pre-line text-neutral-600 dark:text-neutral-300">
              {selected.content || "暂无详细内容"}
            </p>

            {error ? (
              <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                {error}
              </p>
            ) : null}

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-black/[0.06] pt-4 dark:border-white/10">
              <span className="text-[11px] text-neutral-400">
                {selected.readAt ? `已读于 ${formatDate(selected.readAt)}` : "尚未标记已读"}
              </span>
              {selected.readAt ? (
                <button type="button" disabled className="btn-secondary h-9 px-4 text-xs">
                  已读
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void markRead(selected.id)}
                  disabled={readingId === selected.id}
                  className="btn-primary h-9 px-4 text-xs"
                >
                  {readingId === selected.id ? "标记中…" : "我知道了"}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
