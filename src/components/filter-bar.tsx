"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/select";

/** 排序选项 */
const SORT_OPTIONS = [
  { value: "recent", label: "最近发布" },
  { value: "name", label: "按名称" },
  { value: "downloads", label: "下载最多" },
] as const;

/**
 * 应用墙筛选栏：关键词搜索（防抖）、类型、分类、标签与排序。
 * @param props.categories 可选分类
 * @param props.tags 可选标签
 * @param props.sections 可选分区（由后台分区管理维护）
 * @returns 筛选控件
 */
export function FilterBar({
  categories,
  tags,
  sections,
}: {
  categories: string[];
  tags: string[];
  sections: { key: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const typeOptions = [{ value: "", label: "全部" }, ...sections.map((section) => ({ value: section.key, label: section.name }))];

  const currentQuery = params.get("q") ?? "";
  const activeType = params.get("type") ?? "";
  const activeCategory = params.get("category") ?? "";
  const activeTag = params.get("tag") ?? "";
  const activeSort = params.get("sort") ?? "recent";

  const [query, setQuery] = useState(currentQuery);
  const [syncedQuery, setSyncedQuery] = useState(currentQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 地址栏关键词被外部改变（清空筛选、前进后退）时同步输入框
  if (syncedQuery !== currentQuery) {
    setSyncedQuery(currentQuery);
    setQuery(currentQuery);
  }

  // 卸载时清理未触发的防抖任务
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  /**
   * 将补丁合并进当前查询串并替换地址，不产生历史记录。
   * @param patch 需要设置或清除的查询参数，空字符串表示删除
   * @returns 无
   */
  function applyPatch(patch: Record<string, string>): void {
    const next = new URLSearchParams(params.toString());
    // 切换其他筛选时保留输入框里尚未防抖提交的关键词
    if (!("q" in patch)) {
      const trimmed = query.trim();
      if (trimmed) next.set("q", trimmed);
      else next.delete("q");
    }
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    const search = next.toString();
    startTransition(() => {
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    });
  }

  /**
   * 搜索框输入，300 毫秒防抖后写入地址栏。
   * @param value 输入内容
   * @returns 无
   */
  function handleQueryChange(value: string): void {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => applyPatch({ q: value.trim() }), 300);
  }

  const hasFilters =
    Boolean(currentQuery) || Boolean(activeType) || Boolean(activeCategory) || Boolean(activeTag);

  return (
    <div className="surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">搜索应用</span>
          <input
            type="search"
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            placeholder="搜索应用名称或简介"
            className="input-apple pr-9"
          />
          {isPending ? (
            <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-brand">…</span>
          ) : null}
        </label>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full bg-[rgba(118,118,128,0.12)] p-1 shadow-[inset_0_0_0_1px_rgba(29,29,31,0.05)] backdrop-blur-md">
            {typeOptions.map((option) => (
              <button
                key={option.label}
                type="button"
                onClick={() => applyPatch({ type: option.value })}
                className={`rounded-full px-3 py-1.5 text-[12px] whitespace-nowrap transition ${
                  activeType === option.value
                    ? "bg-white/90 font-medium text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9),0_1px_2px_rgba(22,32,64,0.08)]"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="sr-only" htmlFor="sort-select">
            排序方式
          </label>
          <Select
            id="sort-select"
            value={activeSort}
            onChange={(next) => applyPatch({ sort: next === "recent" ? "" : next })}
            ariaLabel="排序方式"
            className="w-auto"
            menuClassName="right-0 w-max min-w-full"
            options={SORT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] text-ink-muted">分类</span>
        <Chip active={!activeCategory} onClick={() => applyPatch({ category: "" })}>
          全部
        </Chip>
        {categories.map((category) => (
          <Chip
            key={category}
            active={activeCategory === category}
            onClick={() => applyPatch({ category: activeCategory === category ? "" : category })}
          >
            {category}
          </Chip>
        ))}
      </div>

      {tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] text-ink-muted">标签</span>
          <Chip active={!activeTag} onClick={() => applyPatch({ tag: "" })}>
            全部
          </Chip>
          {tags.map((tag) => (
            <Chip
              key={tag}
              active={activeTag === tag}
              onClick={() => applyPatch({ tag: activeTag === tag ? "" : tag })}
            >
              {tag}
            </Chip>
          ))}
        </div>
      ) : null}

      {hasFilters ? (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setQuery("");
              applyPatch({ q: "", type: "", category: "", tag: "", sort: "" });
            }}
            className="btn-ghost btn-xs"
          >
            清空筛选
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 筛选标签按钮。
 * @param props.active 是否为当前选中项
 * @param props.onClick 点击回调
 * @param props.children 文案
 * @returns 标签按钮
 */
function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-[12px] whitespace-nowrap transition duration-200 ${
        active
          ? "bg-[rgba(0,102,204,0.86)] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.42),inset_0_1.5px_0_rgba(255,255,255,0.55),0_1px_1px_rgba(0,52,116,0.16)] backdrop-blur-md"
          : "bg-white/40 text-ink-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,0.65)] transition hover:bg-white/70 hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
