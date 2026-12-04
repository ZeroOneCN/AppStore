import { redirect } from "next/navigation";

/**
 * 旧「更新日志」入口：目标 IA 已取消管理员更新日志，统一并入日志中心。
 * @returns 不渲染内容
 */
export default function AdminChangelogRedirect() {
  redirect("/admin/logs");
}
