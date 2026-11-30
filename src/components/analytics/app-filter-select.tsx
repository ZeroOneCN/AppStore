"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/select";

/**
 * 统计应用筛选器：切换应用时保留时间范围等其他查询参数。
 * @param props.apps 可选应用
 * @param props.value 当前选中的应用 ID，空字符串表示全部
 * @returns 应用筛选下拉框
 */
export function AppFilterSelect({
  apps,
  value,
}: {
  apps: { id: string; name: string }[];
  value: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /**
   * 切换应用后跳转到新的统计地址。
   * @param appId 应用 ID，空字符串表示全部应用
   * @returns 无
   */
  function handleChange(appId: string): void {
    const next = new URLSearchParams(searchParams.toString());
    if (appId) next.set("app", appId);
    else next.delete("app");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-xs text-ink-muted">应用</span>
      <Select
        value={value}
        onChange={handleChange}
        ariaLabel="按应用筛选统计"
        className="min-w-0 flex-1 sm:w-44 sm:flex-none"
        menuClassName="w-full"
        options={[
          { value: "", label: "全部应用" },
          ...apps.map((app) => ({ value: app.id, label: app.name })),
        ]}
      />
    </div>
  );
}
