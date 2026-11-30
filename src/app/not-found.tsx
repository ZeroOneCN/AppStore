import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

/**
 * 全局 404 页面，垂直居中并提供返回入口。
 * @returns 空态内容
 */
export default function NotFound() {
  return (
    <div className="page-center page-shell py-16 text-center">
      <div className="flex flex-col items-center">
        <BrandLogo size={56} className="opacity-90" />
        <p className="mt-6 text-[12px] font-medium tracking-[0.16em] text-brand">404</p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.022em] text-ink sm:text-[40px]">
          页面或应用不存在
        </h1>
        <p className="mt-2 text-[14px] text-ink-muted">
          链接可能已失效，或该应用未公开。
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="btn-primary">
            返回首页
          </Link>
          <Link href="/apps" className="btn-secondary">
            浏览应用
          </Link>
        </div>
      </div>
    </div>
  );
}
