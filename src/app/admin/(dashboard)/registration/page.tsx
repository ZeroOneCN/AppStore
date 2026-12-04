import { redirect } from "next/navigation";

/**
 * 旧「注册管理」入口，重定向到账号管理的注册设置页签。
 * @returns 不渲染内容
 */
export default function AdminRegistrationRedirect() {
  redirect("/admin/accounts?tab=registration");
}
