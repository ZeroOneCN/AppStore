import { redirect } from "next/navigation";

/**
 * 旧「数据统计」入口，重定向到数据中心的数据概览页签。
 * @returns 不渲染内容
 */
export default function AdminStatsRedirect() {
  redirect("/admin/data");
}
