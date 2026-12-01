"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * 服务端数据刷新按钮：触发当前页面重新取数，用于查看最新磁盘与内存占用。
 * @param props.label 按钮文案
 * @returns 刷新按钮
 */
export function RefreshButton({ label = "刷新" }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      className="btn-quiet btn-xs"
    >
      {pending ? "刷新中…" : label}
    </button>
  );
}
