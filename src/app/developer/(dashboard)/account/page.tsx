import { connection } from "next/server";
import { Suspense } from "react";
import { DocsEmbedded } from "@/app/(public)/docs/page";
import { PasswordForm } from "@/components/admin/password-form";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { ApiKeyManager } from "@/components/developer/api-key-manager";
import { DeveloperProfileForm } from "@/components/developer/developer-profile-form";
import { PageHeader } from "@/components/page-header";
import { requireDeveloperPage } from "@/server/http/guards";
import { getDeveloperById } from "@/server/services/developer.service";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 账号设置页签 */
type AccountTab = "account" | "api-key" | "docs";

/**
 * 读取页签，非法值回退到账号资料。
 * @param params 查询参数
 * @returns 当前页签
 */
function readTab(params: Record<string, string | string[] | undefined>): AccountTab {
  const raw = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  if (raw === "api-key" || raw === "docs") return raw;
  return "account";
}

/**
 * 开发者账号数据区：账号资料、API Key 与接入文档三个页签。
 * @param props.searchParams 查询参数
 * @returns 账号设置内容
 */
async function DeveloperAccountContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const session = await requireDeveloperPage();
  const tab = readTab(await searchParams);

  const tabs = (
    <ConsoleTabs
      items={[
        { href: "/developer/account", label: "账号资料", active: tab === "account" },
        { href: "/developer/account?tab=api-key", label: "API Key", active: tab === "api-key" },
        { href: "/developer/account?tab=docs", label: "接入文档", active: tab === "docs" },
      ]}
    />
  );

  if (tab === "api-key") {
    return (
      <div className="w-full">
        <PageHeader
          title="账号设置"
          description="签发 API Key 供脚本或流水线调用写接口；明文仅在创建时返回一次"
        />
        {tabs}
        <ApiKeyManager />
      </div>
    );
  }

  if (tab === "docs") {
    return (
      <div className="w-full">
        <PageHeader
          title="接入文档"
          description="推荐接入一站式同步接口：一次请求完成更新检查与统计上报；另附单点更新检查、增量更新（OTA）补丁、安装上报与版本扫描说明"
        />
        {tabs}
        <DocsEmbedded />
      </div>
    );
  }

  const developer = await getDeveloperById(session.sub);

  return (
    <div className="w-full">
      <PageHeader
        title="账号设置"
        description={`当前登录：${developer.username}，可修改账户名称、显示名与登录密码`}
      />
      {tabs}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <DeveloperProfileForm
          username={developer.username}
          displayName={developer.displayName}
        />
        <PasswordForm note="修改成功后当前会话会退出，需使用新密码重新登录开发者门户。" />
      </div>
    </div>
  );
}

/**
 * 开发者账号设置页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function DeveloperAccountPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-8 w-40 rounded-[11px] bg-parchment" />
          <div className="h-9 w-64 rounded-[8px] bg-parchment" />
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-72 rounded-[12px] bg-parchment" />
            <div className="h-72 rounded-[12px] bg-parchment" />
          </div>
        </div>
      }
    >
      <DeveloperAccountContent searchParams={searchParams} />
    </Suspense>
  );
}
