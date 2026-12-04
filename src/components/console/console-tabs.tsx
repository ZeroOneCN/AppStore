import Link from "next/link";

/** 页签项 */
export interface ConsoleTabItem {
  href: string;
  label: string;
  active: boolean;
}

/**
 * 控制台页签。
 * 使用下划线式页签承载同一域下的子页面，选中态以珊瑚色底线标记，
 * 与卡片内的分段控件区分层级；移动端横向滚动不换行。
 * @param props.items 页签列表
 * @returns 页签结构
 */
export function ConsoleTabs({ items }: { items: ConsoleTabItem[] }) {
  return (
    <nav className="console-tabs" role="tablist" aria-label="页面分区">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          role="tab"
          aria-selected={item.active}
          className="console-tab"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
