"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/feedback";
import { errorMessageOf, inputClass, labelClass } from "@/components/admin/ui";

/**
 * 开发者资料表单：修改登录账户名称与显示名。
 * @param props.username 当前账户名称
 * @param props.displayName 当前显示名
 * @returns 资料表单
 */
export function DeveloperProfileForm({
  username,
  displayName,
}: {
  username: string;
  displayName: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ username, displayName });
  const [saving, setSaving] = useState(false);

  /**
   * 保存账户名称与显示名。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/dev/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username.trim(),
          displayName: form.displayName.trim(),
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(payload, "保存失败，请稍后重试"));
        return;
      }

      const data = payload as { username?: string; displayName?: string } | null;
      if (data?.username) {
        setForm({ username: data.username, displayName: data.displayName ?? "" });
      }
      toast.success("账户资料已更新");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="surface w-full space-y-4 p-6">
      <div>
        <h2 className="text-sm font-semibold">账户资料</h2>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          账户名称用于登录，修改后请使用新名称登录；先前的登录状态保持有效。
        </p>
      </div>

      <div>
        <label htmlFor="profile-username" className={labelClass}>
          账户名称
        </label>
        <input
          id="profile-username"
          required
          minLength={3}
          maxLength={32}
          pattern="[a-zA-Z0-9_-]{3,32}"
          value={form.username}
          onChange={(event) => setForm((prev) => ({ ...prev, username: event.target.value }))}
          className={inputClass}
          placeholder="3-32 位字母、数字、下划线或连字符"
        />
      </div>

      <div>
        <label htmlFor="profile-display" className={labelClass}>
          显示名称
        </label>
        <input
          id="profile-display"
          maxLength={40}
          value={form.displayName}
          onChange={(event) => setForm((prev) => ({ ...prev, displayName: event.target.value }))}
          className={inputClass}
          placeholder="展示在应用卡片上的名称，可留空"
        />
      </div>

      <button type="submit" disabled={saving} className="btn-primary w-full">
        {saving ? "保存中…" : "保存账户资料"}
      </button>
    </form>
  );
}
