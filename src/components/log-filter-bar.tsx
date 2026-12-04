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
 * @returns 筛选表单
 */
export function LogFilterBar({
  basePath,
  actions,
  keyword,
  action,
  range,
}: {
  basePath: string;
  actions: string[];
  keyword: string;
  action: string;
  range: string;
}) {
  const filtered = Boolean(keyword || action || range);

  return (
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
  );
}
