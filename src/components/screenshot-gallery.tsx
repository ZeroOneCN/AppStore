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
   * 重新计算总页数：滚动宽度除以可视宽度，向上取整。
   * @returns 无
   */
  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setPageCount(Math.max(1, Math.ceil((track.scrollWidth - 2) / track.clientWidth)));
    setPage(Math.round(track.scrollLeft / track.clientWidth));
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
   * 按整页左右切换。
   * @param direction -1 上一页，1 下一页
   * @returns 无
   */
  function turnPage(direction: -1 | 1): void {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth, behavior: "smooth" });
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

  const canGoPrev = page > 0;
  const canGoNext = page < pageCount - 1;

  return (
    <>
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={() => {
            const track = trackRef.current;
            if (!track) return;
            setPage(Math.round(track.scrollLeft / track.clientWidth));
          }}
          className="no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-smooth"
        >
          {images.map((src, index) => (
            <button
              key={src}
              type="button"
              onClick={() => setCurrent(index)}
              className="relative aspect-[9/16] w-[calc(50%-4px)] shrink-0 snap-start overflow-hidden rounded-[14px] border border-hairline bg-parchment transition duration-300 hover:border-brand/40 sm:w-[calc(25%-6px)]"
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
            disabled={!canGoPrev}
            aria-label="上一组截图"
            className="absolute top-1/2 left-1 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/90 text-ink shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white/90"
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
            disabled={!canGoNext}
            aria-label="下一组截图"
            className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/90 text-ink shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white/90"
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
        <span>共 {images.length} 张 · 可左右滑动查看更多</span>
        <span className="tabular-nums">
          {Math.min(page + 1, pageCount)} / {pageCount}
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
