import { AchievementIcon } from "@/components/achievement-icon";
import type { DeveloperAchievementItem } from "@/lib/achievements";

/**
 * 格式化日期。
 * @param value ISO 时间
 * @returns 本地日期
 */
function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 开发者成就墙：展示已解锁成就与未解锁进度。
 * @param props.enabled 成就系统是否开启
 * @param props.items 成就列表
 * @returns 成就墙
 */
export function AchievementWall({
  enabled,
  items,
}: {
  enabled: boolean;
  items: DeveloperAchievementItem[];
}) {
  if (!enabled) {
    return (
      <div className="surface px-5 py-12 text-center">
        <p className="text-sm font-medium">成就系统暂未开启</p>
        <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          管理员开启后，这里会展示可解锁的成就与进度。
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="surface px-5 py-12 text-center">
        <p className="text-sm font-medium">暂无成就</p>
        <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          管理员配置成就后会显示在这里。
        </p>
      </div>
    );
  }

  const unlockedCount = items.filter((item) => item.unlocked).length;

  return (
    <div className="space-y-5">
      <div className="surface flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <p className="text-sm font-semibold">已解锁 {unlockedCount} / {items.length}</p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            达成条件后会在登录或刷新后台时自动提示。
          </p>
        </div>
        <div className="h-2 w-full max-w-[220px] overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
          <div
            className="h-full rounded-full bg-brand transition-all"
            style={{ width: `${Math.round((unlockedCount / items.length) * 100)}%` }}
          />
        </div>
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
        {items.map((item) => {
          const percent = Math.min(100, Math.round((item.progressValue / item.threshold) * 100));
          return (
            <div
              key={item.id}
              className={`surface flex flex-col p-5 ${
                item.unlocked ? "" : "opacity-95"
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                    item.unlocked
                      ? "bg-brand text-white"
                      : "bg-black/[0.05] text-neutral-400 dark:bg-white/10 dark:text-neutral-500"
                  }`}
                >
                  <AchievementIcon icon={item.icon} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <span className="truncate">{item.name}</span>
                    {item.unlocked ? (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                        已解锁
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-4 text-neutral-500 dark:text-neutral-400">
                    {item.description || `${item.metricLabel}达到 ${item.threshold}`}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>{item.metricLabel}</span>
                  <span className="tabular-nums">
                    {item.progressValue} / {item.threshold}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.unlocked ? "bg-brand" : "bg-brand/50"
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-neutral-400">
                  {item.unlocked && item.unlockedAt
                    ? `解锁于 ${formatDate(item.unlockedAt)}`
                    : percent >= 100
                      ? "已达成，刷新页面后自动解锁"
                      : `距${item.metricLabel}还差 ${Math.max(item.threshold - item.progressValue, 0)}`}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
