import Link from "next/link";
import { Select } from "@/components/ui/select";
import { AUDIT_ACTION_LABEL } from "@/server/services/audit.service";

/** 日志时间范围选项 */
const RANGE_OPTIONS = [
  { value: "", label: "全部时间" },
  { value: "24h", label: "近 24 小时" },
  { value: "7d", label: "近 7 天" },
  { value: "30d", label: "近 30 天" },
];

/**
 * 操作日志筛选栏：关键词、操作类型与时间范围，提交后以查询参数回填到列表。
 * 使用 GET 表单，筛选条件同时保留在分页链接里。
 * @param props.basePath 当前日志页路径
 * @param props.actions 可筛选的操作类型键
 * @param props.keyword 当前关键词
 * @param props.action 当前操作类型
 * @param props.range 当前时间范围
 * @param props.preset 当前快捷筛选（归属转移 / 协作者变更）
 * @returns 筛选表单
 */
export function LogFilterBar({
  basePath,
  actions,
  keyword,
  action,
  range,
  preset = "",
}: {
  basePath: string;
  actions: string[];
  keyword: string;
  action: string;
  range: string;
  preset?: string;
}) {
  const filtered = Boolean(keyword || action || range || preset);

  /**
   * 生成快捷筛选链接，保留关键词与时间范围。
   * @param value 快捷筛选键，空字符串表示全部
   * @returns 链接地址
   */
  function presetHref(value: string): string {
    const search = new URLSearchParams();
    if (keyword) search.set("q", keyword);
    if (range) search.set("range", range);
    if (value) search.set("preset", value);
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  }

  return (
    <>
      <form
        method="get"
        action={basePath}
        className="console-toolbar rounded-[12px] border border-hairline bg-[var(--claude-canvas)]"
      >
        <input
          type="search"
          name="q"
          defaultValue={keyword}
          maxLength={60}
          placeholder="搜索对象、说明、操作者或 IP"
          aria-label="搜索日志"
          className="input-apple h-10 min-w-[12rem] flex-1"
        />

        <Select
          name="action"
          defaultValue={action}
          ariaLabel="操作类型"
          placeholder="全部操作"
          className="h-10 w-full sm:w-48"
          options={[
            { value: "", label: "全部操作" },
            ...actions.map((key) => ({
              value: key,
              label: AUDIT_ACTION_LABEL[key] ?? key,
              hint: key,
            })),
          ]}
        />

        <Select
          name="range"
          defaultValue={range}
          ariaLabel="时间范围"
          placeholder="全部时间"
          className="h-10 w-full sm:w-40"
          options={RANGE_OPTIONS}
        />

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button type="submit" className="btn-primary btn-sm h-10 flex-1 sm:flex-none">
            筛选
          </button>
          {filtered ? (
            <Link href={basePath} className="btn-quiet btn-sm h-10 flex-1 sm:flex-none">
              重置
            </Link>
          ) : null}
        </div>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-ink-muted">快捷筛选</span>
        {[
          { value: "", label: "全部" },
          { value: "transfer", label: "归属转移" },
          { value: "collaborator", label: "协作者变更" },
        ].map((item) => (
          <Link
            key={item.value || "all"}
            href={presetHref(item.value)}
            aria-current={preset === item.value ? "true" : undefined}
            className={`rounded-full px-3 py-1 transition ${
              preset === item.value
                ? "bg-[var(--claude-strong)] font-medium text-ink"
                : "bg-[var(--claude-soft)] text-ink-muted hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </>
  );
}
