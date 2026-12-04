import { redirect } from "next/navigation";

/**
 * 旧「接入文档」入口，重定向到账号设置的文档页签。
 * @returns 不渲染内容
 */
export default function DeveloperDocsRedirect() {
  redirect("/developer/account?tab=docs");
}
