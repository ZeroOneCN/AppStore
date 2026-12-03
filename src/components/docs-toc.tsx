"use client";

import { useEffect, useState } from "react";

/**
 * 文档目录：滚动时高亮当前章节，点击跳转到对应锚点。
 * @param props.items 章节列表
 * @returns 目录导航
 */
export function DocsToc({ items }: { items: Array<{ id: string; label: string }> }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((node): node is HTMLElement => Boolean(node));
    if (headings.length === 0 || typeof IntersectionObserver === "undefined") return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = items.find((item) => visible.has(item.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-96px 0px -62% 0px", threshold: [0, 1] },
    );
    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav className="mt-3 space-y-1" aria-label="文档目录">
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          aria-current={active === item.id ? "location" : undefined}
          className={`block rounded-lg px-2.5 py-1.5 text-[13px] transition ${
            active === item.id
              ? "bg-brand-soft font-medium text-brand"
              : "text-neutral-500 hover:bg-black/[0.04] hover:text-brand"
          }`}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
