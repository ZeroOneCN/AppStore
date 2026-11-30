import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { SiteNav } from "@/components/site-nav";
import { getSession } from "@/server/http/session";
import { getSiteSettings } from "@/server/services/settings.service";

/**
 * 前台顶部导航：品牌、主导航与登录入口。
 * 采用 Apple 式双层导航节奏：全局导航 12px 细字，右侧为胶囊主操作。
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
    <header className="glass-bar sticky top-0 z-30">
      <div className="page-shell">
        <div className="flex h-12 items-center justify-between gap-4 sm:h-14">
          <div className="flex min-w-0 items-center gap-7">
            <Link href="/" className="group flex min-w-0 items-center gap-2">
              <BrandLogo size={26} className="shrink-0" />
              <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">{siteName}</span>
            </Link>
            <div className="hidden sm:block">
              <SiteNav />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={consoleHref}
              className="inline-flex min-h-8 items-center justify-center rounded-full bg-brand px-4 text-[13px] leading-none text-white transition duration-200 hover:bg-brand-deep active:scale-[0.96]"
            >
              {consoleLabel}
            </Link>
          </div>
        </div>

        {/* 移动端：导航独占一行，避免品牌、导航与登录按钮挤在一行 */}
        <div className="border-t border-hairline py-1.5 sm:hidden">
          <SiteNav />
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
    <header className="glass-bar sticky top-0 z-30">
      <div className="page-shell">
        <div className="flex h-12 items-center justify-between gap-4 sm:h-14">
          <div className="flex items-center gap-2">
            <span className="h-[26px] w-[26px] rounded-[22%] bg-black/[0.06]" />
            <span className="h-3.5 w-24 rounded bg-black/[0.06]" />
          </div>
          <span className="h-8 w-16 rounded-full bg-black/[0.06]" />
        </div>
        <div className="border-t border-hairline py-2 sm:hidden">
          <span className="block h-6 w-40 rounded-full bg-black/[0.05]" />
        </div>
      </div>
    </header>
  );
}
