"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 前台导航项 */
const NAV_ITEMS = [
  { href: "/", label: "首页", exact: true },
  { href: "/apps", label: "应用", exact: false },
  { href: "/docs", label: "接入文档", exact: false },
];

/**
 * 前台主导航，按当前路径高亮；Apple 全局导航使用 12px 细字与宽松行距。
 * @returns 导航链接
 */
export function SiteNav() {
  const pathname = usePathname();

  return (
    <nav
      // 移动端横向可滑动但隐藏滚动条，桌面端不产生滚动容器，避免导航下方出现滚动条轨道
      className="no-scrollbar flex items-center gap-6 overflow-x-auto text-[12px] leading-none sm:overflow-visible"
      aria-label="主导航"
    >
      {NAV_ITEMS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap transition ${
              active ? "font-medium text-ink" : "text-ink/80 hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
