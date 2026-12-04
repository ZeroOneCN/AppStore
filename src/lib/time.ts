/**
 * 计算某个时间点距今的小时数。
 * 独立成模块，避免在组件渲染体内直接调用 Date.now。
 * @param iso ISO 时间字符串
 * @returns 小时数；解析失败返回 0
 */
export function hoursSince(iso: string): number {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, (Date.now() - time) / 3_600_000);
}

/**
 * 生成距今若干毫秒的时间点，供查询条件使用。
 * @param milliseconds 毫秒数
 * @returns 时间点
 */
export function millisecondsAgo(milliseconds: number): Date {
  return new Date(Date.now() - milliseconds);
}

/**
 * 计算比例变化，用于概览摘要。
 * @param current 当前值
 * @param previous 对比值
 * @returns 变化百分比；对比值为 0 时返回 null
 */
export function changePercent(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}
