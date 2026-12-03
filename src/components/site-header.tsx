import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { SiteNav } from "@/components/site-nav";
import { getSession } from "@/server/http/session";
import { getSiteSettings } from "@/server/services/settings.service";

/**
 * 前台顶部导航：品牌、主导航与登录入口。
 * 悬浮玻璃胶囊：品牌、导航与登录入口共处一层，内容从胶囊下方穿过并被虚化。
 * @returns 毛玻璃导航栏
 */
export async function SiteHeader() {
  const session = await getSession();
  const { siteName } = await getSiteSettings();

  const consoleHref = session
    ? session.role === "admin"
      ? "/admin/apps"
      : "/developer/apps"
    : "/login";
  const consoleLabel = session ? "进入控制台" : "登录";

  return (
    <header className="sticky top-0 z-50 pt-3 pb-2">
      <div className="page-shell">
        {/* 悬浮玻璃胶囊导航：滚动时内容从胶囊下方穿过并被虚化 */}
        <div className="glass-bar glass flex h-14 items-center gap-2 rounded-full pr-2 pl-4 sm:gap-6 sm:pl-6">
          <Link href="/" className="group flex min-w-0 shrink-0 items-center gap-2">
            <BrandLogo size={27} className="shrink-0" />
            <span className="hidden truncate text-[15px] font-semibold tracking-[-0.01em] sm:inline">{siteName}</span>
          </Link>

          <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto sm:overflow-visible">
            <SiteNav />
          </div>

          <Link
            href={consoleHref}
            className="btn-primary btn-sm shrink-0"
          >
            {consoleLabel}
          </Link>
        </div>
      </div>
    </header>
  );
}

/**
 * 导航栏骨架，供会话读取期间占位。
 * @returns 占位结构
 */
export function SiteHeaderSkeleton() {
  return (
    <header className="sticky top-0 z-50 pt-3 pb-2">
      <div className="page-shell">
        <div className="glass flex h-14 items-center justify-between gap-4 rounded-full pr-2 pl-4 sm:pl-6">
          <div className="flex items-center gap-2">
            <span className="size-[27px] rounded-[22%] bg-black/[0.06]" />
            <span className="h-3.5 w-24 rounded bg-black/[0.06]" />
          </div>
          <span className="h-9 w-20 rounded-full bg-black/[0.06]" />
        </div>
      </div>
    </header>
  );
}
