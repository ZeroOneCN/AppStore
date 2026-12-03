import { PageHeader } from "@/components/page-header";
import type { ChangelogEntry, ChangelogTag } from "@/lib/changelog";
import { CHANGELOG, CHANGELOG_TOTAL } from "@/lib/changelog";

/** 同一天内按标签聚合后的更新分组 */
interface TagGroup {
  tag: ChangelogTag;
  entries: ChangelogEntry[];
}

/**
 * 将同一天的更新按标签聚合，标签按首次出现顺序排列，同类标签只展示一次。
 * @param entries 当天更新条目
 * @returns 标签分组
 */
function groupByTag(entries: ChangelogEntry[]): TagGroup[] {
  const groups = new Map<ChangelogTag, ChangelogEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.tag);
    if (list) list.push(entry);
    else groups.set(entry.tag, [entry]);
  }
  return [...groups.entries()].map(([tag, list]) => ({ tag, entries: list }));
}

/** 分类标签样式 */
const TAG_STYLE: Record<ChangelogTag, string> = {
  上线: "bg-brand-soft text-brand",
  功能: "bg-parchment text-ink",
  优化: "bg-parchment text-ink-muted",
  修复: "bg-[#fff9ec] text-[#8a6100]",
  安全: "bg-[#fdf2f1] text-[#c0392b]",
  客户端: "bg-brand-soft text-brand",
  数据: "bg-parchment text-ink-muted",
};

/**
 * 更新日志视图：管理员与开发者后台共用。
 * @returns 更新日志内容
 */
export function ChangelogView() {
  return (
    <div className="w-full">
      <PageHeader title="更新日志" description="从项目上线到现在的功能、优化与修复记录" />

      <div className="surface mb-6 flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="text-sm font-medium">应用仓库持续更新中</p>
          <p className="mt-1 text-xs text-ink-muted">
            上线于 2026-11-25，已记录 {CHANGELOG_TOTAL} 项更新
          </p>
        </div>
        <span className="chip">最新：{CHANGELOG[0]?.date}</span>
      </div>

      <div className="space-y-4">
        {CHANGELOG.map((day, dayIndex) => (
          <details
            key={day.date}
            open={dayIndex === 0}
            className="surface group overflow-hidden"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold tabular-nums">{day.date}</span>
                <span className="text-[11px] text-ink-muted">{day.entries.length} 项更新</span>
                {dayIndex === 0 ? (
                  <span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand">
                    最新
                  </span>
                ) : null}
              </div>
              <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
                <span className="group-open:hidden">展开</span>
                <span className="hidden group-open:inline">收起</span>
                <svg
                  viewBox="0 0 24 24"
                  className="size-3.5 transition group-open:rotate-180"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </span>
            </summary>

            <div className="space-y-6 border-t border-hairline px-5 py-4">
              {groupByTag(day.entries).map((group) => (
                <div key={`${day.date}-${group.tag}`}>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${TAG_STYLE[group.tag]}`}
                  >
                    {group.tag}
                  </span>

                  <div className="mt-3 space-y-4">
                    {group.entries.map((entry, index) => (
                      <div key={entry.title} className={index > 0 ? "border-t border-hairline pt-4" : undefined}>
                        <h2 className="text-sm font-semibold">{entry.title}</h2>
                        <ul className="mt-2 space-y-1.5 text-[13px] leading-6 text-ink-muted">
                          {entry.items.map((item) => (
                            <li key={item} className="flex gap-2">
                              <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-hairline" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
