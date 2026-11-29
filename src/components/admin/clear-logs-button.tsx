"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConfirm, useToast } from "@/components/ui/feedback";

/**
 * 清空操作日志按钮，二次确认后调用删除接口。
 * @returns 操作按钮
 */
export function ClearLogsButton() {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [loading, setLoading] = useState(false);

  /**
   * 确认后清空日志并刷新页面。
   * @returns 无
   */
  async function handleClear(): Promise<void> {
    const confirmed = await confirm({
      title: "清空操作日志",
      description: "确定清空全部操作日志？该操作不可撤销。",
      confirmText: "清空",
      danger: true,
    });
    if (!confirmed) return;

    setLoading(true);
    try {
      const response = await fetch("/api/admin/logs", { method: "DELETE" });
      if (!response.ok) {
        toast.error("清除失败，请稍后重试");
        return;
      }
      toast.success("操作日志已清空");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleClear}
        disabled={loading}
        className="btn-secondary min-h-9 px-4 py-2 text-xs text-rose-600 hover:text-rose-700 dark:text-rose-300"
      >
        {loading ? "清除中…" : "清除日志"}
      </button>
    </div>
  );
}
