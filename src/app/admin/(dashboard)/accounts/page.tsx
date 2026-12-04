import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DevelopersManager } from "@/components/admin/developers-manager";
import { InviteCodeManager } from "@/components/admin/invite-code-manager";
import { RegistrationModeForm } from "@/components/admin/registration-mode-form";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";
import { listDevelopers } from "@/server/services/developer.service";
import { countInviteCodes, listInviteCodes } from "@/server/services/invite-code.service";
import { getSiteSettings } from "@/server/services/settings.service";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 账号管理页签 */
type AccountsTab = "developers" | "registration";

/**
 * 读取页签参数，非法值回退到开发者账号。
 * @param params 查询参数
 * @returns 当前页签
 */
function readTab(params: Record<string, string | string[] | undefined>): AccountsTab {
  const raw = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  return raw === "registration" ? "registration" : "developers";
}

/**
 * 账号管理数据区：开发者账号与注册设置分页签共用同一域。
 * @param props.searchParams 查询参数
 * @returns 账号管理内容
 */
async function AccountsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const tab = readTab(await searchParams);
  await requireAdminPage(tab === "registration" ? "/admin/accounts?tab=registration" : "/admin/accounts");

  const tabs = (
    <ConsoleTabs
      items={[
        { href: "/admin/accounts", label: "开发者账号", active: tab === "developers" },
        {
          href: "/admin/accounts?tab=registration",
          label: "注册设置",
          active: tab === "registration",
        },
      ]}
    />
  );

  if (tab === "registration") {
    const [{ registrationMode }, items, stats] = await Promise.all([
      getSiteSettings(),
      listInviteCodes(),
      countInviteCodes(),
    ]);

    return (
      <div className="w-full">
        <PageHeader
          eyebrow="账号"
          title="账号管理"
          description="控制开发者自助注册，并管理邀请码；配置保存在数据库后台并优先生效"
        />
        {tabs}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <RegistrationModeForm mode={registrationMode} />
          <InviteCodeManager items={items} stats={stats} />
        </div>
      </div>
    );
  }

  const developers = await listDevelopers();

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="账号"
        title="账号管理"
        description="创建开发者账号、启停权限与重置密码；开发者从统一登录入口进入自己的控制台"
        actions={
          <Link href="/login" target="_blank" rel="noreferrer" className="btn-secondary">
            打开统一登录页
          </Link>
        }
      />
      {tabs}
      <DevelopersManager developers={developers} />
    </div>
  );
}

/**
 * 账号管理页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminAccountsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-parchment" />
          <div className="h-9 w-56 rounded-[8px] bg-parchment" />
          <div className="h-64 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <AccountsContent searchParams={searchParams} />
    </Suspense>
  );
}
