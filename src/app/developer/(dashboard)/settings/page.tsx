import { connection } from "next/server";
import { Suspense } from "react";
import { PasswordForm } from "@/components/admin/password-form";
import { ApiKeyManager } from "@/components/developer/api-key-manager";
import { DeveloperProfileForm } from "@/components/developer/developer-profile-form";
import { PageHeader } from "@/components/page-header";
import { requireDeveloperPage } from "@/server/http/guards";
import { getDeveloperById } from "@/server/services/developer.service";

/**
 * 开发者账号设置数据区：账户资料与密码安全。
 * @returns 资料与改密表单
 */
async function DeveloperSettingsContent() {
  await connection();
  const session = await requireDeveloperPage();
  const developer = await getDeveloperById(session.sub);

  return (
    <div className="w-full">
      <PageHeader
        title="账号设置"
        description={`当前登录：${developer.username}，可修改账户名称、显示名与登录密码`}
      />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <DeveloperProfileForm
          username={developer.username}
          displayName={developer.displayName}
        />
        <PasswordForm note="修改成功后当前会话会退出，需使用新密码重新登录开发者门户。" />
      </div>

      <ApiKeyManager />
    </div>
  );
}

/**
 * 开发者账号设置页。
 * @returns 页面内容
 */
export default function DeveloperSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-8 w-40 rounded-[11px] bg-parchment" />
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-72 rounded-[18px] bg-parchment" />
            <div className="h-72 rounded-[18px] bg-parchment" />
          </div>
        </div>
      }
    >
      <DeveloperSettingsContent />
    </Suspense>
  );
}
