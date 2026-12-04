import Link from "next/link";
import { getSession } from "@/server/http/session";
import { getSiteSettings } from "@/server/services/settings.service";
import { SpikeMark } from "./spike-mark";

/** 锚点导航项 */
const NAV_LINKS = [
  { href: "#what", label: "是什么" },
  { href: "#features", label: "能力" },
  { href: "#integrate", label: "接入" },
  { href: "#compare", label: "对比" },
  { href: "#faq", label: "问答" },
];

/**
 * 宣传首页顶部导航：锚点菜单、浏览应用与登录入口。
 * 与控制台一样按会话角色指向各自默认页。
 * @returns 导航结构
 */
export async function MarketingHeader() {
  const [session, settings] = await Promise.all([getSession(), getSiteSettings()]);
  const consoleHref = session
    ? session.role === "admin"
      ? "/admin"
      : "/developer"
    : "/login";

  return (
    <header className="mk-nav">
      <div className="mk-wrap mk-nav__inner">
        <Link className="mk-brand" href="#top">
          <SpikeMark className="mk-spike" />
          {settings.siteName}
        </Link>

        <nav className="mk-nav__links" aria-label="主导航">
          {NAV_LINKS.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>

        <div className="mk-nav__right">
          <Link className="mk-text-link" href="/apps">
            浏览应用
          </Link>
          <Link className="mk-btn mk-btn--primary" href={consoleHref}>
            {session ? "进入控制台" : "登录控制台"}
          </Link>
        </div>
      </div>
    </header>
  );
}

/**
 * 导航骨架，会话读取期间占位，避免首屏跳动。
 * @returns 占位结构
 */
export function MarketingHeaderSkeleton() {
  return (
    <header className="mk-nav" aria-hidden>
      <div className="mk-wrap mk-nav__inner">
        <span className="h-4 w-28 rounded bg-black/[0.06]" />
        <span className="ml-auto h-9 w-24 rounded-[8px] bg-black/[0.06]" />
      </div>
    </header>
  );
}
