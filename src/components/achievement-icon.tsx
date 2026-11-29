import { ACHIEVEMENT_ICON_PATHS, isAchievementIcon } from "@/lib/achievements";

/**
 * 成就图标：按预设标识渲染内置 SVG。
 * @param props.icon 图标标识
 * @param props.className 额外样式
 * @returns 图标元素
 */
export function AchievementIcon({ icon, className }: { icon: string; className?: string }) {
  const path = isAchievementIcon(icon)
    ? ACHIEVEMENT_ICON_PATHS[icon]
    : ACHIEVEMENT_ICON_PATHS.trophy;
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "size-5"}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}
