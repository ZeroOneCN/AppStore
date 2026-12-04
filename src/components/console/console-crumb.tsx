"use client";

import { usePathname } from "next/navigation";
import type { ConsoleNavItem } from "@/components/console/console-nav";

/**
 * 解析当前路径对应的导航项。
 * 带查询串的导航项先剥掉查询串再比较，取最长前缀匹配，避免父级与子级同时命中。
 * @param pathname 当前路径
 * @param items 导航项
 * @returns 命中的导航项
 */
function resolveActive(pathname: string, items: ConsoleNavItem[]): ConsoleNavItem | null {
  const matched = items
    .map((item) => ({ item, base: item.href.split("?")[0] }))
    .filter(({ base }) => pathname === base || pathname.startsWith(`${base}/`))
    .sort((a, b) => b.base.length - a.base.length);
  return matched[0]?.item ?? null;
}

/**
 * 顶栏面包屑：应用仓库 / 控制台名称 / 当前页面。
 * @param props.consoleName 控制台名称
 * @param props.items 导航项
 * @returns 面包屑文本
 */
export function ConsoleCrumb({
  consoleName,
  items,
}: {
  consoleName: string;
  items: ConsoleNavItem[];
}) {
  const pathname = usePathname();
  const active = resolveActive(pathname, items);

  return (
    <p className="hidden min-w-0 items-center gap-2 text-[13px] text-ink-muted md:flex">
      <span className="font-medium text-ink">应用仓库</span>
      <span aria-hidden className="text-hairline">
        /
      </span>
      <span className="truncate">{consoleName}</span>
      {active ? (
        <>
          <span aria-hidden className="text-hairline">
            /
          </span>
          <span className="truncate text-ink">{active.label}</span>
        </>
      ) : null}
    </p>
  );
}
