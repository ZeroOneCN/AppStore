import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/admin/login-form";
import { getSession } from "@/server/http/session";
import { getSiteSettings } from "@/server/services/settings.service";

/** 登录页查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * 读取登录后跳转目标，仅接受站内路径。
 * @param params 查询参数
 * @returns 站内路径或 null
 */
function readNext(params: Record<string, string | string[] | undefined>): string | null {
  const value = params.next;
  const next = typeof value === "string" ? value : Array.isArray(value) ? value[0] : null;
  if (!next || !next.startsWith("/") || next.startsWith("//")) return null;
  return next.slice(0, 200);
}

/**
 * 统一登录数据区：已登录用户直接跳转到对应控制台。
 * @param props.searchParams 查询参数，支持 next 回跳
 * @returns 登录卡片
 */
async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();

  const session = await getSession();
  if (session) {
    redirect(session.role === "admin" ? "/admin" : "/developer");
  }

  const next = readNext(await searchParams);
  const { siteName, registrationMode } = await getSiteSettings();

  return (
    <div className="w-full max-w-[420px]">
      <div className="mb-7 flex flex-col items-center text-center">
        <BrandLogo size={56} />
        <h1 className="mt-4 font-[family-name:var(--claude-serif)] text-[30px] leading-tight font-normal tracking-[-0.5px] text-ink">
          {siteName}
        </h1>
        <p className="mt-2 max-w-[20rem] text-[13px] leading-6 text-ink-muted">
          管理员与开发者使用同一入口，登录后自动进入对应控制台
        </p>
      </div>

      <div className="console-panel px-6 py-7 sm:px-8">
        <p className="console-eyebrow text-center">Console Access</p>
        <h2 className="mb-6 text-center text-[17px] font-medium tracking-[-0.01em] text-ink">
          登录账号
        </h2>
        <LoginForm next={next} />
        {registrationMode !== "OFF" ? (
          <p className="mt-5 border-t border-hairline pt-4 text-center text-[12px] text-ink-muted">
            还没有开发者账号？
            <Link href="/register" className="ml-1 text-link">
              {registrationMode === "INVITE" ? "使用邀请码注册" : "立即注册"}
            </Link>
          </p>
        ) : null}
        <p className="mt-5 text-center text-[11px] leading-5 text-ink-muted">
          连续输错 5 次将锁定 5 分钟
        </p>
      </div>

      <div className="mt-6 flex items-center justify-center gap-4 text-[12px] text-ink-muted">
        <Link href="/" className="transition hover:text-ink">
          ← 返回首页
        </Link>
        <span aria-hidden className="text-hairline">
          /
        </span>
        <Link href="/apps" className="transition hover:text-ink">
          浏览应用
        </Link>
      </div>
    </div>
  );
}

/**
 * 登录页骨架。
 * @returns 占位结构
 */
function LoginSkeleton() {
  return (
    <div className="w-full max-w-[420px] animate-pulse">
      <div className="mx-auto h-14 w-14 rounded-[22%] bg-parchment" />
      <div className="mx-auto mt-5 h-7 w-40 rounded bg-parchment" />
      <div className="mt-8 h-72 rounded-[12px] border border-hairline bg-parchment" />
    </div>
  );
}

/**
 * 登录页：奶油画布上居中的控制台入口。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="console-shell theme-claude relative flex min-h-screen flex-col items-center justify-center overflow-x-clip px-5 py-12">
      <Suspense fallback={<LoginSkeleton />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
