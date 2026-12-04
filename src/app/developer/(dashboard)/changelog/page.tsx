import { redirect } from "next/navigation";

/**
 * 旧「更新日志」入口，重定向到日志中心的更新日志页签。
 * @returns 不渲染内容
 */
export default function DeveloperChangelogRedirect() {
  redirect("/developer/logs?tab=updates");
}
