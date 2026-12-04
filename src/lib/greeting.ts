/**
 * 按当前时间生成问候语，供后台概览页标题使用。
 * 放在独立模块中，避免在组件渲染体内直接读取系统时间。
 * @param date 参考时间，默认当前时间
 * @returns 问候语
 */
export function greetingFor(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 6) return "凌晨好";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}
