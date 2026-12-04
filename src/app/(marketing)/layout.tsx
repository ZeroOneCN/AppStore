import { Suspense } from "react";
import {
  MarketingFooter,
  MarketingFooterSkeleton,
} from "@/components/marketing/marketing-footer";
import {
  MarketingHeader,
  MarketingHeaderSkeleton,
} from "@/components/marketing/marketing-header";
import "./marketing.css";

/**
 * 宣传首页布局：Claude 主题作用域 + 营销页头页脚。
 * 只服务 `/`，`/apps`、`/docs` 等仍由 (public) 布局承接。
 * @param props.children 页面内容
 * @returns 布局结构
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-claude mk-page">
      <Suspense fallback={<MarketingHeaderSkeleton />}>
        <MarketingHeader />
      </Suspense>

      <main id="top" className="flex flex-1 flex-col">
        {children}
      </main>

      <Suspense fallback={<MarketingFooterSkeleton />}>
        <MarketingFooter />
      </Suspense>
    </div>
  );
}
