import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/admin/logout-button";
import { ConsoleNav, type ConsoleNavItem } from "@/components/console/console-nav";

/**
 * 后台统一外壳：桌面固定侧边栏、移动端顶部导航。
 * @param props.consoleName 控制台名称
 * @param props.items 导航项
 * @param props.username 当前用户名
 * @param props.roleLabel 角色说明
 * @param props.children 页面内容
 * @returns 后台布局
 */
export function ConsoleShell({
  consoleName,
  items,
  username,
  roleLabel,
  children,
}: {
  consoleName: string;
  items: ConsoleNavItem[];
  username: string;
  roleLabel: string;
  children: React.ReactNode;
}) {
  const initial = username.slice(0, 1).toUpperCase() || "A";

  return (
    <div className="console-shell min-h-screen bg-canvas text-ink">
      {/* 桌面侧边栏 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-hairline bg-white md:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <BrandLogo size={28} />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em]">应用仓库</p>
            <p className="truncate text-[11px] text-ink-muted">{consoleName}</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <ConsoleNav items={items} />
        </div>

        <div className="border-t border-hairline p-3">
          <div className="mb-3 flex items-center gap-2.5 rounded-[11px] bg-parchment px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{username}</p>
              <p className="truncate text-[11px] text-ink-muted">{roleLabel}</p>
            </div>
          </div>

          <div className="btn-group">
            <Link
              href="/apps"
              target="_blank"
              rel="noreferrer"
              className="btn-secondary min-h-9 px-3 text-[12px]"
            >
              浏览应用
            </Link>
            <LogoutButton className="btn-secondary min-h-9 w-full px-3 text-[12px]" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col md:pl-64">
        {/* 移动端顶部导航 */}
        <header className="glass-bar sticky top-0 z-20 md:hidden">
          <div className="flex h-14 items-center justify-between gap-3 px-4">
            <Link href={items[0]?.href ?? "/"} className="flex min-w-0 items-center gap-2">
              <BrandLogo size={24} />
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em]">{consoleName}</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5">
              <LogoutButton className="btn-secondary min-h-8 px-2.5 text-[12px]" />
            </div>
          </div>
          <div className="border-t border-hairline px-3 py-1.5">
            <ConsoleNav items={items} orientation="horizontal" />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-4 py-7 sm:px-6 md:px-8 md:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
