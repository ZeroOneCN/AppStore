import { redirect } from "next/navigation";

/**
 * 旧「流量统计」入口，重定向到数据中心的流量页签。
 * @returns 不渲染内容
 */
export default function AdminTrafficRedirect() {
  redirect("/admin/data?tab=traffic");
}
