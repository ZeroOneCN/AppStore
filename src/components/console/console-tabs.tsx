import Link from "next/link";

/** 页签项 */
export interface ConsoleTabItem {
  href: string;
  label: string;
  active: boolean;
}

/**
 * 控制台页签：使用分段控件承载同一域下的子页面，选中态为强奶油底。
 * @param props.items 页签列表
 * @returns 页签结构
 */
export function ConsoleTabs({ items }: { items: ConsoleTabItem[] }) {
  return (
    <div className="segmented mb-4 inline-flex w-fit max-w-full flex-wrap" role="tablist">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          role="tab"
          aria-selected={item.active}
          className={`segmented-item ${
            item.active
              ? "bg-[var(--claude-strong)] font-medium text-ink"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}
