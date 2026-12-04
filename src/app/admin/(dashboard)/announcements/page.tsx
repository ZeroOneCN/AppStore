import { redirect } from "next/navigation";

/**
 * 旧公告路由：统一收口到运营中心的公告管理页签。
 * @returns 不渲染内容
 */
export default function AdminAnnouncementsPage() {
  redirect("/admin/operations?tab=announcement");
}
