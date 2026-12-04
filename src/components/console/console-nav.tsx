"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** 后台导航项 */
export type ConsoleNavItem = {
  href: string;
  label: string;
  /** SVG path，用于侧边栏图标 */
  icon: string;
  /** 分组名称 */
  group: string;
};

/**
 * 计算当前应高亮的导航项。
 * 带查询串的导航项（如账号页的文档页签）优先精确匹配；
 * 其余按路径最长前缀匹配，避免父级与子级同时选中。
 * @param pathname 当前路径
 * @param search 当前查询串（不含问号）
 * @param items 导航项
 * @returns 高亮项地址
 */
function resolveActiveHref(
  pathname: string,
  search: string,
  items: ConsoleNavItem[],
): string {
  const full = search ? `${pathname}?${search}` : pathname;
  const exact = items.find((item) => item.href === full);
  if (exact) return exact.href;

  const matched = items
    .filter((item) => !item.href.includes("?"))
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length);
  return matched[0]?.href ?? "";
}

/**
 * 后台导航，支持侧边栏纵向与移动端横向两种形态。
 * 纵向每一项使用同一图标尺寸、同一行高与同一左内边距，
 * 分组标题与菜单文字左对齐到 38px 文本列，保证整栏文字位置统一。
 * @param props.items 导航项
 * @param props.orientation 排列方向
 * @returns 导航结构
 */
export function ConsoleNav({
  items,
  orientation = "vertical",
}: {
  items: ConsoleNavItem[];
  orientation?: "vertical" | "horizontal";
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeHref = resolveActiveHref(pathname, searchParams.toString(), items);

  if (orientation === "horizontal") {
    return (
      <nav
        className="no-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto px-1"
        aria-label="后台导航"
      >
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center rounded-[8px] px-3 py-1.5 text-[12px] leading-none whitespace-nowrap transition ${
                active
                  ? "bg-[var(--claude-strong)] font-medium text-ink"
                  : "text-ink-muted hover:bg-[rgba(20,20,19,0.05)] hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  const grouped = items.map((item, index) => ({
    item,
    showGroup: index === 0 || items[index - 1]?.group !== item.group,
  }));

  return (
    <nav className="space-y-0.5" aria-label="后台导航">
      {grouped.map(({ item, showGroup }, index) => {
        const active = item.href === activeHref;

        return (
          <div key={item.href}>
            {showGroup ? (
              <p
                className={`pr-3 pb-1.5 pl-[38px] text-[10px] leading-4 font-medium tracking-[0.14em] text-ink-muted uppercase ${
                  index === 0 ? "" : "pt-3"
                }`}
              >
                {item.group}
              </p>
            ) : null}
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] leading-none transition ${
                active
                  ? "bg-[var(--claude-strong)] font-medium text-ink"
                  : "text-ink-muted hover:bg-[rgba(20,20,19,0.05)] hover:text-ink"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="size-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d={item.icon} />
              </svg>
              <span className="whitespace-nowrap">{item.label}</span>
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
