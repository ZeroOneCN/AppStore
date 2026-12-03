import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/admin/logout-button";
import { ConsoleNav, type ConsoleNavItem } from "@/components/console/console-nav";

/**
 * 后台统一外壳：桌面固定侧边栏 + 内容区顶部导航。
 * 登录用户信息集中在内容区顶栏右侧，侧栏只保留品牌与菜单。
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
    <div className="console-shell min-h-screen text-ink">
      {/* 桌面侧边栏：仅品牌与菜单 */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[rgba(29,29,31,0.06)] bg-[rgba(255,255,255,0.52)] shadow-[inset_-1px_0_0_rgba(255,255,255,0.75)] backdrop-blur-2xl backdrop-saturate-150 md:flex">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-[rgba(29,29,31,0.06)] px-5">
          <BrandLogo size={26} />
          <div className="min-w-0">
            <p className="truncate text-[14px] leading-5 font-semibold tracking-[-0.01em]">应用仓库</p>
            <p className="truncate text-[11px] leading-4 text-ink-muted">{consoleName}</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <ConsoleNav items={items} />
        </div>

        <div className="shrink-0 border-t border-[rgba(29,29,31,0.06)] px-5 py-3 text-[11px] leading-5 text-ink-muted">
          自托管分发 · {consoleName}
        </div>
      </aside>

      <div className="flex min-h-screen flex-col md:pl-64">
        {/* 内容区顶部导航：左侧位置信息，右侧登录用户与操作 */}
        <header className="console-topbar">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <Link href={items[0]?.href ?? "/"} className="flex min-w-0 items-center gap-2 md:hidden">
              <BrandLogo size={22} />
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em]">{consoleName}</span>
            </Link>

            <p className="hidden min-w-0 items-center gap-2 text-[13px] text-ink-muted md:flex">
              <span className="font-medium text-ink">应用仓库</span>
              <span aria-hidden className="text-hairline">
                /
              </span>
              <span className="truncate">{consoleName}</span>
            </p>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link
                href="/apps"
                target="_blank"
                rel="noreferrer"
                className="btn-quiet btn-sm hidden sm:inline-flex"
              >
                浏览应用
              </Link>

              <div className="flex items-center gap-2 rounded-full border border-hairline bg-white py-1 pr-3 pl-1">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
                  {initial}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="max-w-[7.5rem] truncate text-[12px] font-medium">{username}</p>
                  <p className="truncate text-[10px] text-ink-muted">{roleLabel}</p>
                </div>
              </div>

              <LogoutButton className="btn-quiet btn-sm" />
            </div>
          </div>

          {/* 移动端：菜单独占一行横向滚动 */}
          <div className="border-t border-hairline px-2 py-1.5 md:hidden">
            <ConsoleNav items={items} orientation="horizontal" />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-4 py-6 sm:px-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
