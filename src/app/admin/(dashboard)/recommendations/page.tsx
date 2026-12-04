import { redirect } from "next/navigation";

/**
 * 旧推荐位路由：统一收口到运营中心的推荐管理页签。
 * @returns 不渲染内容
 */
export default function AdminRecommendationsPage() {
  redirect("/admin/operations");
}
