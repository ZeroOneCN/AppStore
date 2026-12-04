/**
 * 开发者后台页面切换占位：立即给出与内容区一致的骨架，避免导航时整块空白。
 * @returns 骨架屏
 */
export default function DeveloperDashboardLoading() {
  return (
    <div className="animate-pulse space-y-5" aria-label="页面加载中">
      <div className="h-3 w-20 rounded bg-[var(--claude-hair)]" />
      <div className="h-9 w-52 rounded-[10px] bg-[var(--claude-hair)]" />
      <div className="h-4 w-full max-w-lg rounded bg-[var(--claude-hair)]" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-24 rounded-[12px] bg-[var(--claude-card)]" />
        ))}
      </div>
      <div className="h-64 rounded-[12px] bg-[var(--claude-soft)]" />
      <div className="h-52 rounded-[12px] bg-[var(--claude-soft)]" />
    </div>
  );
}
