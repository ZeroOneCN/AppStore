import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/admin/logout-button";
import { ConsoleCrumb } from "@/components/console/console-crumb";
import { ConsoleNav, type ConsoleNavItem } from "@/components/console/console-nav";

/**
 * 后台统一外壳。
 * 桌面端为 248px 实心软色侧栏（品牌 → 菜单 → 用户卡），内容区 56px 顶栏 + 居中内容；
 * 移动端收起侧栏，将导航压缩为顶栏下方一行横向可滚动菜单。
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
    <div className="console-shell theme-claude min-h-screen text-ink">
      {/* 桌面侧栏：软色底 + 发丝线，底部固定用户卡 */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col border-r border-hairline bg-[var(--claude-soft)] md:flex">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-hairline px-5">
          <BrandLogo size={26} />
          <div className="min-w-0">
            <p className="truncate text-[14px] leading-5 font-semibold tracking-[-0.01em]">
              应用仓库
            </p>
            <p className="truncate text-[11px] leading-4 text-ink-muted">{consoleName}</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4 [scrollbar-gutter:stable]">
          <ConsoleNav items={items} />
        </div>

        <div className="shrink-0 border-t border-hairline px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--claude-coral-active)] text-[12px] font-semibold text-white">
              {initial}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-medium text-ink">{username}</p>
              <p className="truncate text-[11px] text-ink-muted">{roleLabel}</p>
            </div>
            <LogoutButton className="btn-quiet btn-xs shrink-0" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col md:pl-[256px]">
        {/* 顶栏：面包屑 + 浏览应用；移动端展示品牌与退出 */}
        <header className="sticky top-0 z-30 border-b border-hairline bg-[var(--claude-canvas)]">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Link href={items[0]?.href ?? "/"} className="flex min-w-0 items-center gap-2 md:hidden">
              <BrandLogo size={22} />
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em]">
                {consoleName}
              </span>
            </Link>

            <ConsoleCrumb consoleName={consoleName} items={items} />

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link
                href="/apps"
                target="_blank"
                rel="noreferrer"
                className="btn-quiet btn-sm hidden sm:inline-flex"
              >
                浏览应用
              </Link>
              <LogoutButton className="btn-quiet btn-xs md:hidden" />
            </div>
          </div>

          {/* 移动端：导航独占一行，横向滚动 */}
          <div className="border-t border-hairline px-2 py-1.5 md:hidden">
            <ConsoleNav items={items} orientation="horizontal" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
