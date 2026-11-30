/**
 * 指标卡片：数值、名称与补充说明。
 * @param props.label 指标名称
 * @param props.value 指标数值
 * @param props.hint 补充说明
 * @param props.tone 可选强调色
 * @returns 统计卡片
 */
export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: "default" | "brand";
}) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] leading-none text-ink-muted">{label}</p>
      <p
        className={`mt-2 text-[26px] leading-none font-semibold tracking-[-0.022em] tabular-nums sm:text-[28px] ${
          tone === "brand" ? "text-brand" : "text-ink"
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-2 text-[11px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}
