"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 截图画廊：一屏四张（移动端两张）的横向翻页视图，支持左右切换与点击放大预览。
 * @param props.images 截图地址列表
 * @param props.name 应用名称，用于替代文本
 * @returns 画廊元素
 */
export function ScreenshotGallery({ images, name }: { images: string[]; name: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);

  /**
   * 重新计算总页数与当前页：总页数按滚动宽度取整，当前页按滚动位置在总可滚动距离中的比例换算，
   * 避免「一屏 4 张但总数不是 4 的倍数」时页码与箭头状态算错。
   * @returns 无
   */
  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const pages = Math.max(1, Math.ceil((track.scrollWidth - 2) / track.clientWidth));
    setPageCount(pages);
    setPage(
      maxScroll <= 0 || pages <= 1
        ? 0
        : Math.min(pages - 1, Math.round((track.scrollLeft / maxScroll) * (pages - 1))),
    );
  }, []);

  // 监听容器尺寸与截图数量变化，更新页数
  useEffect(() => {
    measure();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure, images.length]);

  /**
   * 左右切换：每次滚动一屏，到达两端后循环回另一端，箭头始终可点。
   * @param direction -1 向左，1 向右
   * @returns 无
   */
  function turnPage(direction: -1 | 1): void {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll <= 0) return;

    const target =
      direction === 1
        ? track.scrollLeft >= maxScroll - 4
          ? 0
          : Math.min(maxScroll, track.scrollLeft + track.clientWidth)
        : track.scrollLeft <= 4
          ? maxScroll
          : Math.max(0, track.scrollLeft - track.clientWidth);

    track.scrollTo({ left: target, behavior: "smooth" });
  }

  /**
   * 切换到上一张大图。
   * @returns 无
   */
  const showPrev = useCallback(() => {
    setCurrent((index) => (index === null ? null : (index - 1 + images.length) % images.length));
  }, [images.length]);

  /**
   * 切换到下一张大图。
   * @returns 无
   */
  const showNext = useCallback(() => {
    setCurrent((index) => (index === null ? null : (index + 1) % images.length));
  }, [images.length]);

  // 预览打开时监听键盘操作
  useEffect(() => {
    if (current === null) return;
    /**
     * 键盘事件处理。
     * @param event 键盘事件
     * @returns 无
     */
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") setCurrent(null);
      if (event.key === "ArrowLeft") showPrev();
      if (event.key === "ArrowRight") showNext();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, showNext, showPrev]);

  if (images.length === 0) {
    return (
      <div className="grid place-items-center rounded-[18px] border border-dashed border-hairline py-10 text-[13px] text-ink-muted">
        暂无截图
      </div>
    );
  }

  return (
    <>
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={measure}
          className="no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-smooth"
        >
          {images.map((src, index) => (
            <button
              key={src}
              type="button"
              onClick={() => setCurrent(index)}
              className="relative aspect-[9/16] w-[78%] shrink-0 snap-start overflow-hidden rounded-[14px] border border-hairline bg-parchment transition duration-300 hover:border-brand/40 sm:w-[calc(25%-6px)]"
              aria-label={`查看第 ${index + 1} 张截图`}
            >
              <Image
                src={src}
                alt={`${name} 截图 ${index + 1}`}
                fill
                unoptimized
                sizes="(max-width: 640px) 45vw, 22vw"
                className="object-cover"
              />
            </button>
          ))}
        </div>

        {pageCount > 1 ? (
          <button
            type="button"
            onClick={() => turnPage(-1)}
            aria-label="上一组截图，到头后回到最后一组"
            title="上一组"
            className="absolute top-1/2 left-1 hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/90 text-ink shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition hover:bg-white active:scale-95 sm:grid"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m15 6-6 6 6 6" />
            </svg>
          </button>
        ) : null}

        {pageCount > 1 ? (
          <button
            type="button"
            onClick={() => turnPage(1)}
            aria-label="下一组截图，到尾后回到第一组"
            title="下一组"
            className="absolute top-1/2 right-1 hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/90 text-ink shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition hover:bg-white active:scale-95 sm:grid"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-ink-muted">
        <span>共 {images.length} 张 · 左右滑动查看</span>
        <span className="tabular-nums">
          第 {Math.min(page + 1, pageCount)} / {pageCount} 组
        </span>
      </div>

      {current !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${name} 截图预览`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setCurrent(null)}
        >
          <div
            className="relative h-[80vh] w-full max-w-3xl"
            onClick={(event) => event.stopPropagation()}
          >
            <Image
              src={images[current]}
              alt={`${name} 截图 ${current + 1}`}
              fill
              unoptimized
              sizes="90vw"
              className="object-contain"
            />
          </div>

          <button
            type="button"
            onClick={() => setCurrent(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1 text-sm text-white transition hover:bg-white/25"
          >
            关闭
          </button>
          {images.length > 1 ? (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  showPrev();
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/15 px-3 py-2 text-white transition hover:bg-white/25"
                aria-label="上一张"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  showNext();
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/15 px-3 py-2 text-white transition hover:bg-white/25"
                aria-label="下一张"
              >
                ›
              </button>
            </>
          ) : null}
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-xs text-white">
            {current + 1} / {images.length}
          </span>
        </div>
      ) : null}
    </>
  );
}
