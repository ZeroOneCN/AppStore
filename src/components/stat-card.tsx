/**
 * 指标单元：名称、衬线数字与补充说明。
 * 需要与 .console-metrics 指标带配合使用，由父容器负责列数与分隔线。
 * @param props.label 指标名称
 * @param props.value 指标数值
 * @param props.hint 补充说明
 * @param props.tone 可选强调色
 * @returns 指标单元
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
    <div className="console-metric">
      <p className="console-metric__label">{label}</p>
      <p
        className="console-metric__value"
        style={tone === "brand" ? { color: "var(--claude-coral-active)" } : undefined}
      >
        {value}
      </p>
      {hint ? <p className="console-metric__hint">{hint}</p> : null}
    </div>
  );
}
