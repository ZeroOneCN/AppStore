import { redirect } from "next/navigation";

/**
 * 旧「开发账号」入口，重定向到账号管理。
 * @returns 不渲染内容
 */
export default function AdminDevelopersRedirect() {
  redirect("/admin/accounts");
}
