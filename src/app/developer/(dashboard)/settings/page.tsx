import { redirect } from "next/navigation";

/**
 * 旧「账号设置」入口，重定向到账号设置页。
 * @returns 不渲染内容
 */
export default function DeveloperSettingsRedirect() {
  redirect("/developer/account");
}
