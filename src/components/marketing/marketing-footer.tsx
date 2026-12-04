import Link from "next/link";
import { getSiteSettings } from "@/server/services/settings.service";
import { SpikeMark } from "./spike-mark";

/**
 * 宣传首页页脚：品牌介绍、产品 / 资源 / 联系三列与版权行。
 * 站点名来自站点设置，读取失败时由 Suspense 保留骨架。
 * @returns 页脚结构
 */
export async function MarketingFooter() {
  const { siteName } = await getSiteSettings();

  return (
    <footer className="mk-footer">
      <div className="mk-wrap">
        <div className="mk-footer__top">
          <div className="mk-footer__brand">
            <SpikeMark className="mk-spike" />
            <div>
              <b>{siteName}</b>
              <p>自托管应用分发与更新通道。安装包、版本与数据都留在自己的服务器。</p>
            </div>
          </div>

          <div className="mk-footer__col">
            <b>产品</b>
            <a href="#what">是什么</a>
            <a href="#features">能力</a>
            <a href="#integrate">接入</a>
          </div>

          <div className="mk-footer__col">
            <b>资源</b>
            <Link href="/docs">接入文档</Link>
            <Link href="/apps">浏览应用</Link>
            <Link href="/login">登录控制台</Link>
          </div>

          <div className="mk-footer__col">
            <b>联系</b>
            <a href="mailto:service@01iot.top">service@01iot.top</a>
            <a href="#faq">常见问题</a>
          </div>
        </div>

        <div className="mk-footer__bottom">
          <span>© 2026 应用仓库</span>
          <span>自托管 · 应用分发与更新通道</span>
        </div>
      </div>
    </footer>
  );
}

/**
 * 页脚骨架，站点设置读取期间占位。
 * @returns 占位结构
 */
export function MarketingFooterSkeleton() {
  return (
    <footer className="mk-footer" aria-hidden>
      <div className="mk-wrap">
        <div className="mk-footer__top">
          <div className="h-24 rounded-[12px] bg-white/[0.04]" />
          <div className="h-24 rounded-[12px] bg-white/[0.04]" />
          <div className="h-24 rounded-[12px] bg-white/[0.04]" />
          <div className="h-24 rounded-[12px] bg-white/[0.04]" />
        </div>
      </div>
    </footer>
  );
}
