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
      // 窄屏横向可滑动并隐藏滚动条，避免胶囊被撑破
      className="no-scrollbar flex items-center gap-1 overflow-x-auto sm:gap-1.5"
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
            className={`flex h-9 shrink-0 items-center rounded-full px-3 text-[13px] leading-none whitespace-nowrap transition duration-200 sm:px-3.5 ${
              active
                ? "bg-white/90 font-medium text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9),0_1px_2px_rgba(22,32,64,0.06)]"
                : "text-ink/75 hover:bg-white/55 hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
