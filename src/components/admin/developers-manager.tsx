"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConfirm, useToast } from "@/components/ui/feedback";
import { formatDateTime } from "@/lib/format";
import type { DeveloperListItem } from "@/server/services/developer.service";
import { errorMessageOf, inputClass, labelClass } from "./ui";

/** 新建开发者表单状态 */
interface CreateState {
  username: string;
  displayName: string;
  password: string;
  /** 应用数量上限，字符串便于输入，提交时转数字，0 表示不限 */
  maxApps: string;
  allowPrivateApps: boolean;
}

/**
 * 开发者账号管理：新建、启用停用与重置密码。
 * @param props.developers 开发者列表
 * @returns 管理界面
 */
export function DevelopersManager({ developers }: { developers: DeveloperListItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState<CreateState>({
    username: "",
    displayName: "",
    password: "",
    maxApps: "0",
    allowPrivateApps: true,
  });
  const [creating, setCreating] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [oneTimePassword, setOneTimePassword] = useState<{ username: string; password: string } | null>(
    null,
  );

  /**
   * 创建开发者账号。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleCreate(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setCreating(true);
    setOneTimePassword(null);
    try {
      const response = await fetch("/api/admin/developers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username,
          displayName: form.displayName,
          password: form.password,
          maxApps: Number(form.maxApps) || 0,
          allowPrivateApps: form.allowPrivateApps,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "创建失败，请检查填写内容"));
        return;
      }
      toast.success(`已创建开发者 ${form.username}，请把初始密码告知对方`);
      setForm({
        username: "",
        displayName: "",
        password: "",
        maxApps: "0",
        allowPrivateApps: true,
      });
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setCreating(false);
    }
  }

  /**
   * 更新开发者的应用额度与私有应用开关。
   * @param developer 目标开发者
   * @param patch 需要更新的权限字段
   * @returns 无
   */
  async function updatePermissions(
    developer: DeveloperListItem,
    patch: { maxApps?: number; allowPrivateApps?: boolean },
  ): Promise<void> {
    setActing(`${developer.id}:perm`);
    try {
      const response = await fetch(`/api/admin/developers/${developer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "更新权限失败"));
        return;
      }
      toast.success("权限已更新");
      router.refresh();
    } catch {
      toast.error("网络异常，操作失败");
    } finally {
      setActing(null);
    }
  }

  /**
   * 切换开发者启用状态。
   * @param developer 目标开发者
   * @returns 无
   */
  async function toggleStatus(developer: DeveloperListItem): Promise<void> {
    const next = developer.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    if (next === "DISABLED") {
      const confirmed = await confirm({
        title: "停用开发者账号",
        description: `停用后 ${developer.username} 将无法登录开发者门户，已发布的应用不受影响。`,
        confirmText: "停用",
        danger: true,
      });
      if (!confirmed) return;
    }

    setActing(`${developer.id}:status`);
    try {
      const response = await fetch(`/api/admin/developers/${developer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "状态更新失败"));
        return;
      }
      toast.success(next === "ACTIVE" ? `已启用 ${developer.username}` : `已停用 ${developer.username}`);
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setActing(null);
    }
  }

  /**
   * 重置开发者密码，明文仅展示一次。
   * @param developer 目标开发者
   * @returns 无
   */
  async function resetPassword(developer: DeveloperListItem): Promise<void> {
    const confirmed = await confirm({
      title: "重置登录密码",
      description: `确定重置 ${developer.username} 的密码？旧密码将立即失效。`,
      confirmText: "重置",
      danger: true,
    });
    if (!confirmed) return;

    setActing(`${developer.id}:reset`);
    setOneTimePassword(null);
    try {
      const response = await fetch(`/api/admin/developers/${developer.id}/reset-password`, {
        method: "POST",
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "重置密码失败"));
        return;
      }
      const password =
        data && typeof data === "object" && "password" in data ? String(data.password) : "";
      if (!password) {
        toast.error("重置成功但未返回新密码，请重试");
        return;
      }
      setOneTimePassword({ username: developer.username, password });
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setActing(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="console-panel">
        <div className="console-panel__head">
          <h2>新建开发者</h2>
          <div className="console-panel__right">
            <span className="console-toolbar__count">由管理员创建，不开放自助注册</span>
          </div>
        </div>
        <div className="console-panel__body pt-4">
          <p className="mb-4 text-[12px] leading-5 text-ink-muted">
            初始密码至少 8 位，创建后请转交对方并提醒修改。
          </p>
        <form
          onSubmit={handleCreate}
          className="mt-4 grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end"
        >
          <div>
            <label htmlFor="dev-username" className={labelClass}>
              用户名
            </label>
            <input
              id="dev-username"
              required
              minLength={3}
              maxLength={32}
              value={form.username}
              onChange={(event) => setForm((prev) => ({ ...prev, username: event.target.value }))}
              className={inputClass}
              placeholder="例如：alice"
            />
          </div>
          <div>
            <label htmlFor="dev-display" className={labelClass}>
              显示名（可选）
            </label>
            <input
              id="dev-display"
              maxLength={40}
              value={form.displayName}
              onChange={(event) => setForm((prev) => ({ ...prev, displayName: event.target.value }))}
              className={inputClass}
              placeholder="例如：爱健身团队"
            />
          </div>
          <div>
            <label htmlFor="dev-password" className={labelClass}>
              初始密码
            </label>
            <input
              id="dev-password"
              required
              minLength={8}
              maxLength={64}
              type="text"
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
              className={inputClass}
              placeholder="至少 8 位"
            />
          </div>
          <div>
            <button type="submit" disabled={creating} className="btn-primary w-full sm:w-auto">
              {creating ? "创建中…" : "创建账号"}
            </button>
          </div>
          <div className="sm:col-span-4">
            <div className="flex flex-wrap items-end gap-5 rounded-[10px] border border-hairline bg-[var(--claude-soft)] px-3.5 py-3">
              <div>
                <label htmlFor="dev-max-apps" className={labelClass}>
                  应用上限
                </label>
                <input
                  id="dev-max-apps"
                  type="number"
                  min={0}
                  max={10000}
                  value={form.maxApps}
                  onChange={(event) => setForm((prev) => ({ ...prev, maxApps: event.target.value }))}
                  className={`${inputClass} w-28`}
                />
                <p className="mt-1 text-[11px] text-ink-muted">0 表示不限制</p>
              </div>
              <label className="flex items-center gap-2 pb-1 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={form.allowPrivateApps}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, allowPrivateApps: event.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--color-brand)]"
                />
                允许创建私有应用
              </label>
            </div>
          </div>
        </form>

        {oneTimePassword ? (
          <div className="mt-3 rounded-[8px] border border-[#f0d9a8] bg-[#fdf1e0] px-3 py-2 text-[13px] text-[#94651f]">
            {oneTimePassword.username} 的新密码：{" "}
            <code className="rounded bg-[var(--claude-canvas)] px-1.5 py-0.5 font-mono text-xs">
              {oneTimePassword.password}
            </code>
            <span className="ml-2 text-xs text-[#94651f]/90">仅显示一次，请立即转交</span>
          </div>
        ) : null}
        </div>
      </section>

      <section className="console-panel">
        <div className="console-panel__head">
          <h2>全部开发者</h2>
          <div className="console-panel__right">
            <span className="console-toolbar__count">共 {developers.length} 个</span>
          </div>
        </div>
        {developers.length === 0 ? (
          <p className="px-5 py-12 text-center text-[13px] text-ink-muted">
            还没有开发者，先在上方创建账号
          </p>
        ) : (
          <div className="console-table-wrap">
            <table className="console-table">
              <thead>
                <tr>
                  <th>开发者</th>
                  <th>状态</th>
                  <th className="is-right">应用 / 上限</th>
                  <th>私有应用</th>
                  <th>创建时间</th>
                  <th className="is-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {developers.map((developer) => (
                  <tr key={developer.id}>
                    <td>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-ink">{developer.username}</p>
                        {developer.displayName ? (
                          <p className="text-[11.5px] text-ink-muted">{developer.displayName}</p>
                        ) : null}
                      </div>
                    </td>
                    <td className="is-nowrap">
                      {developer.status === "ACTIVE" ? (
                        <span className="status-pill status-pill--ok">启用</span>
                      ) : (
                        <span className="status-pill">停用</span>
                      )}
                    </td>
                    <td className="is-right">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{developer.appCount}</span>
                        <span className="text-ink-muted">/</span>
                        <input
                          key={`cap-${developer.maxApps}`}
                          type="number"
                          min={0}
                          max={10000}
                          defaultValue={developer.maxApps}
                          disabled={acting !== null}
                          title="0 表示不限制"
                          onBlur={(event) => {
                            const next = Number(event.target.value);
                            if (!Number.isInteger(next) || next < 0) {
                              event.target.value = String(developer.maxApps);
                              return;
                            }
                            if (next !== developer.maxApps) {
                              void updatePermissions(developer, { maxApps: next });
                            }
                          }}
                          className="h-7 w-16 rounded-[6px] border border-hairline bg-[var(--claude-canvas)] px-1.5 text-right text-[12px]"
                        />
                      </div>
                    </td>
                    <td className="is-nowrap">
                      <label className="inline-flex items-center gap-1.5 text-[12px]">
                        <input
                          key={`private-${String(developer.allowPrivateApps)}`}
                          type="checkbox"
                          defaultChecked={developer.allowPrivateApps}
                          disabled={acting !== null}
                          onChange={(event) =>
                            void updatePermissions(developer, {
                              allowPrivateApps: event.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[var(--color-brand)]"
                        />
                        {developer.allowPrivateApps ? "允许" : "禁止"}
                      </label>
                    </td>
                    <td className="is-nowrap is-muted">{formatDateTime(developer.createdAt)}</td>
                    <td className="is-nowrap">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void toggleStatus(developer)}
                          disabled={acting !== null}
                          className="btn-quiet btn-xs"
                        >
                          {acting === `${developer.id}:status`
                            ? "更新中…"
                            : developer.status === "ACTIVE"
                              ? "停用"
                              : "启用"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void resetPassword(developer)}
                          disabled={acting !== null}
                          className="btn-danger btn-xs"
                        >
                          {acting === `${developer.id}:reset` ? "重置中…" : "重置密码"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
