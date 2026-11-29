"use client";

import { useState } from "react";
import { AchievementIcon } from "@/components/achievement-icon";
import type { PendingAchievementItem } from "@/lib/achievements";

/**
 * 成就解锁弹窗：登录或刷新后台时展示待通知的成就，关闭后标记已通知。
 * @param props.items 待通知的已解锁成就
 * @returns 弹窗内容
 */
export function AchievementUnlockedPopup({ items }: { items: PendingAchievementItem[] }) {
  const [visible, setVisible] = useState(items.length > 0);

  if (!visible || items.length === 0) return null;

  /**
   * 关闭弹窗并标记已通知；失败时下次进入会再次提示。
   * @returns 无
   */
  async function handleClose(): Promise<void> {
    setVisible(false);
    try {
      await fetch("/api/dev/achievements/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: items.map((item) => item.id) }),
      });
    } catch {
      // 标记失败不阻塞使用，下次进入后台会再次提示
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="成就解锁"
      onClick={() => void handleClose()}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-white shadow-2xl sm:rounded-[24px] dark:bg-[#1c1c1e]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative overflow-hidden bg-brand px-5 py-6 text-white">
          <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-white/15" />
          <div className="pointer-events-none absolute -bottom-12 left-10 size-24 rounded-full bg-white/10" />
          <p className="text-[11px] tracking-[0.18em] uppercase opacity-80">Achievement</p>
          <h2 className="mt-1 text-[20px] font-semibold">恭喜，达成新成就</h2>
          <p className="mt-1.5 text-xs opacity-85">
            共 {items.length} 项成就解锁，继续保持！
          </p>
        </div>

        <ul className="divide-y divide-black/[0.05] px-5 dark:divide-white/[0.08]">
          {items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 py-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                <AchievementIcon icon={item.icon} className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold">{item.name}</p>
                <p className="mt-0.5 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">
                  {item.description || `达成条件：${item.threshold}`}
                </p>
              </div>
            </li>
          ))}
        </ul>

        <div className="px-5 pb-5 pt-3">
          <button
            type="button"
            onClick={() => void handleClose()}
            className="btn-primary h-10 w-full text-sm"
          >
            太棒了
          </button>
        </div>
      </div>
    </div>
  );
}
