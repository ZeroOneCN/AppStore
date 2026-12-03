import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { getSiteSettings } from "@/server/services/settings.service";

/** 页脚链接分组 */
const GROUPS = [
  {
    title: "产品",
    links: [
      { href: "/", label: "首页" },
      { href: "/apps", label: "应用广场" },
      { href: "/docs", label: "接入文档" },
    ],
  },
  {
    title: "账号",
    links: [
      { href: "/login", label: "统一登录" },
      { href: "/docs#quick-start", label: "快速开始" },
      { href: "/api/openapi", label: "OpenAPI 规范" },
    ],
  },
];

/**
 * 前台页脚：清玻璃收尾，12px 细字与发丝线分隔，与全站极光画布连续。
 * @returns 页脚结构
 */
export async function SiteFooter() {
  const { siteName } = await getSiteSettings();

  return (
    <footer className="mt-20 border-t border-[rgba(29,29,31,0.06)] bg-[rgba(255,255,255,0.48)] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-2xl backdrop-saturate-150">
      <div className="page-shell py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2">
              <BrandLogo size={24} />
              <span className="text-[13px] font-semibold tracking-[-0.01em]">{siteName}</span>
            </div>
            <p className="mt-3 max-w-sm text-[12px] leading-6 text-ink-muted">
              自建应用分发中心：托管 Android 安装包与网页作品，提供版本管理、签名下载与客户端更新检查能力。
            </p>
          </div>

          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-[12px] font-semibold tracking-[0.01em] text-ink">{group.title}</p>
              <ul className="mt-3 space-y-2.5 text-[12px] text-ink-muted">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="transition hover:text-ink">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(29,29,31,0.06)] pt-5 text-[11px] text-ink-muted">
          <span>© {siteName}</span>
          <span>数据存储在自建服务器上</span>
        </div>
      </div>
    </footer>
  );
}
