"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ACHIEVEMENT_ICON_LABEL,
  ACHIEVEMENT_ICONS,
  ACHIEVEMENT_METRICS,
  ACHIEVEMENT_METRIC_INFO,
  ACHIEVEMENT_TEMPLATES,
  type AchievementMetric,
  type AchievementTemplate,
  type AchievementUnlockDetail,
  type AdminAchievementItem,
} from "@/lib/achievements";
import { useConfirm, useToast } from "@/components/ui/feedback";
import { AchievementIcon } from "@/components/achievement-icon";
import { errorMessageOf, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./ui";

/** 发放开发者候选 */
export interface AchievementDeveloperOption {
  id: string;
  username: string;
  displayName: string;
  status: string;
}

/**
 * 格式化日期时间。
 * @param value ISO 时间
 * @returns 本地日期时间
 */
function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${String(
    date.getHours(),
  ).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * 成就管理：总开关、成就条目增删改、启停、排序与解锁明细。
 * @param props.items 成就列表
 * @param props.enabled 总开关状态
 * @param props.developers 可发放的开发者
 * @returns 管理面板
 */
export function AchievementManager({
  items,
  enabled: initialEnabled,
  developers,
}: {
  items: AdminAchievementItem[];
  enabled: boolean;
  developers: AchievementDeveloperOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();

  const [enabled, setEnabled] = useState(initialEnabled);
  const [switching, setSwitching] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<string>("trophy");
  const [metric, setMetric] = useState<AchievementMetric>("DOWNLOAD_TOTAL");
  const [threshold, setThreshold] = useState("100");
  const [creating, setCreating] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editIcon, setEditIcon] = useState("trophy");
  const [editMetric, setEditMetric] = useState<AchievementMetric>("DOWNLOAD_TOTAL");
  const [editThreshold, setEditThreshold] = useState("100");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [detail, setDetail] = useState<AchievementUnlockDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [grantDeveloperId, setGrantDeveloperId] = useState("");
  const [granting, setGranting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const activeDevelopers = developers.filter((item) => item.status === "ACTIVE");

  /**
   * 套用内置模板，填充新建表单。
   * @param template 成就模板
   * @returns 无
   */
  function applyTemplate(template: AchievementTemplate): void {
    setName(template.name);
    setDescription(template.description);
    setIcon(template.icon);
    setMetric(template.metric);
    setThreshold(String(template.threshold));
  }

  /**
   * 切换总开关。
   * @param next 是否开启
   * @returns 无
   */
  async function handleSwitch(next: boolean): Promise<void> {
    setSwitching(true);
    try {
      const response = await fetch("/api/admin/achievements/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "切换失败"));
        return;
      }
      setEnabled(next);
      toast.success(next ? "成就系统已开启" : "成就系统已关闭");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSwitching(false);
    }
  }

  /**
   * 新建成就。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleCreate(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const value = Number(threshold);
    if (!Number.isInteger(value) || value < 1) {
      toast.error("达成阈值需为正整数");
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/admin/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          icon,
          metric,
          threshold: value,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "创建成就失败"));
        return;
      }
      toast.success("成就已创建");
      setName("");
      setDescription("");
      setIcon("trophy");
      setMetric("DOWNLOAD_TOTAL");
      setThreshold("100");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setCreating(false);
    }
  }

  /**
   * 保存行内编辑。
   * @param item 成就
   * @returns 无
   */
  async function handleSaveEdit(item: AdminAchievementItem): Promise<void> {
    const value = Number(editThreshold);
    if (!Number.isInteger(value) || value < 1) {
      toast.error("达成阈值需为正整数");
      return;
    }
    setBusyId(item.id);
    try {
      const response = await fetch(`/api/admin/achievements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim(),
          icon: editIcon,
          metric: editMetric,
          threshold: value,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "更新成就失败"));
        return;
      }
      toast.success("成就已更新");
      setEditId(null);
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 切换成就启用状态。
   * @param item 成就
   * @returns 无
   */
  async function handleToggle(item: AdminAchievementItem): Promise<void> {
    setBusyId(item.id);
    try {
      const response = await fetch(`/api/admin/achievements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "更新成就失败"));
        return;
      }
      toast.success(item.enabled ? "成就已停用" : "成就已启用");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 删除成就。
   * @param item 成就
   * @returns 无
   */
  async function handleDelete(item: AdminAchievementItem): Promise<void> {
    const confirmed = await confirm({
      title: `删除成就「${item.name}」`,
      description:
        item.unlockCount > 0
          ? `已有 ${item.unlockCount} 位开发者解锁，删除后解锁记录一并移除且不可恢复。`
          : "删除后不可恢复。",
      confirmText: "删除",
      danger: true,
    });
    if (!confirmed) return;

    setBusyId(item.id);
    try {
      const response = await fetch(`/api/admin/achievements/${item.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "删除成就失败"));
        return;
      }
      toast.success("成就已删除");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 打开解锁明细。
   * @param item 成就
   * @returns 无
   */
  async function openDetail(item: AdminAchievementItem): Promise<void> {
    setDetail(null);
    setDetailLoading(true);
    setGrantDeveloperId("");
    try {
      const response = await fetch(`/api/admin/achievements/${item.id}/unlocks`);
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !data) {
        toast.error(errorMessageOf(data, "加载解锁明细失败"));
        return;
      }
      setDetail(data as AchievementUnlockDetail);
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setDetailLoading(false);
    }
  }

  /**
   * 重新加载当前成就的解锁明细。
   * @param id 成就 ID
   * @returns 无
   */
  async function reloadDetail(id: string): Promise<void> {
    const response = await fetch(`/api/admin/achievements/${id}/unlocks`);
    const data: unknown = await response.json().catch(() => null);
    if (response.ok && data) setDetail(data as AchievementUnlockDetail);
  }

  /**
   * 手动发放成就。
   * @returns 无
   */
  async function handleGrant(): Promise<void> {
    if (!detail || !grantDeveloperId) {
      toast.error("请选择要发放的开发者");
      return;
    }
    setGranting(true);
    try {
      const response = await fetch(`/api/admin/achievements/${detail.id}/grant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ developerId: grantDeveloperId }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "发放失败"));
        return;
      }
      toast.success("成就已发放，开发者下次进入后台会收到提示");
      setGrantDeveloperId("");
      await reloadDetail(detail.id);
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setGranting(false);
    }
  }

  /**
   * 收回开发者成就。
   * @param developerId 开发者 ID
   * @returns 无
   */
  async function handleRevoke(developerId: string): Promise<void> {
    if (!detail) return;
    const confirmed = await confirm({
      title: "收回成就",
      description: "若该开发者指标仍然达标，下次进入后台时会再次自动解锁。",
      confirmText: "收回",
      danger: true,
    });
    if (!confirmed) return;

    setRevokingId(developerId);
    try {
      const response = await fetch(`/api/admin/achievements/${detail.id}/grant`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ developerId }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "收回失败"));
        return;
      }
      toast.success("已收回该开发者的成就");
      await reloadDetail(detail.id);
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="surface flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">成就系统</h2>
          <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
            关闭后开发者端隐藏成就入口、停止达成判定，已解锁记录保留，重新开启后继续生效。
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {enabled ? "已开启" : "已关闭"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={switching}
            onClick={() => void handleSwitch(!enabled)}
            className={`relative h-6 w-11 rounded-full transition disabled:opacity-60 ${
              enabled ? "bg-brand" : "bg-neutral-300 dark:bg-neutral-600"
            }`}
          >
            <span
              className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${
                enabled ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>
      </section>

      <form onSubmit={handleCreate} className="surface p-5">
        <h2 className="mb-1 text-sm font-semibold">新增成就</h2>
        <p className="mb-4 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
          选择指标并填写阈值，开发者达到阈值后会在登录或刷新后台时收到解锁提示。
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-neutral-400">快速模板</span>
          {ACHIEVEMENT_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => applyTemplate(template)}
              title={`${ACHIEVEMENT_METRIC_INFO[template.metric].label}达到 ${template.threshold}`}
              className="rounded-full border border-black/[0.08] px-2.5 py-1 text-[11px] text-neutral-600 transition hover:border-brand/40 hover:text-brand dark:border-white/15 dark:text-neutral-300"
            >
              {template.name}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="achievement-name" className={labelClass}>
              成就名称
            </label>
            <input
              id="achievement-name"
              required
              maxLength={20}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
              placeholder="例如 下载达人"
            />
          </div>
          <div>
            <label htmlFor="achievement-desc" className={labelClass}>
              达成说明
            </label>
            <input
              id="achievement-desc"
              maxLength={100}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={inputClass}
              placeholder="例如 累计下载达到 1000 次"
            />
          </div>
          <div>
            <label htmlFor="achievement-icon" className={labelClass}>
              图标
            </label>
            <select
              id="achievement-icon"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              className={inputClass}
            >
              {ACHIEVEMENT_ICONS.map((item) => (
                <option key={item} value={item}>
                  {ACHIEVEMENT_ICON_LABEL[item]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="achievement-metric" className={labelClass}>
              指标
            </label>
            <select
              id="achievement-metric"
              value={metric}
              onChange={(event) => setMetric(event.target.value as AchievementMetric)}
              className={inputClass}
            >
              {ACHIEVEMENT_METRICS.map((item) => (
                <option key={item} value={item}>
                  {ACHIEVEMENT_METRIC_INFO[item].label} · {ACHIEVEMENT_METRIC_INFO[item].description}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="achievement-threshold" className={labelClass}>
              达成阈值
            </label>
            <input
              id="achievement-threshold"
              required
              type="number"
              min={1}
              max={999999999}
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={creating} className={`${primaryButtonClass} w-full`}>
              {creating ? "创建中…" : "新增成就"}
            </button>
          </div>
        </div>
      </form>

      <section className="surface overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/10">
          <div>
            <h2 className="text-sm font-semibold">成就列表</h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              停用后不在开发者端展示，解锁记录保留；修改阈值只影响后续判定。
            </p>
          </div>
          <span className="shrink-0 text-xs text-neutral-400">共 {items.length} 个</span>
        </div>

        {items.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
            还没有成就，请先新增一个。
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
            {items.map((item) => {
              const editing = editId === item.id;
              const busy = busyId === item.id;
              return (
                <li key={item.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                      <AchievementIcon icon={item.icon} className="size-5" />
                    </span>

                    {editing ? (
                      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                        <input
                          value={editName}
                          maxLength={20}
                          onChange={(event) => setEditName(event.target.value)}
                          className="input-apple h-9"
                          aria-label="成就名称"
                        />
                        <input
                          value={editDescription}
                          maxLength={100}
                          onChange={(event) => setEditDescription(event.target.value)}
                          className="input-apple h-9"
                          aria-label="达成说明"
                        />
                        <select
                          value={editIcon}
                          onChange={(event) => setEditIcon(event.target.value)}
                          className="input-apple h-9"
                          aria-label="图标"
                        >
                          {ACHIEVEMENT_ICONS.map((option) => (
                            <option key={option} value={option}>
                              {ACHIEVEMENT_ICON_LABEL[option]}
                            </option>
                          ))}
                        </select>
                        <select
                          value={editMetric}
                          onChange={(event) => setEditMetric(event.target.value as AchievementMetric)}
                          className="input-apple h-9"
                          aria-label="指标"
                        >
                          {ACHIEVEMENT_METRICS.map((option) => (
                            <option key={option} value={option}>
                              {ACHIEVEMENT_METRIC_INFO[option].label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={999999999}
                          value={editThreshold}
                          onChange={(event) => setEditThreshold(event.target.value)}
                          className="input-apple h-9"
                          aria-label="达成阈值"
                        />
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span className="truncate">{item.name}</span>
                          {!item.enabled ? (
                            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                              已停用
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {ACHIEVEMENT_METRIC_INFO[item.metric].label} ≥ {item.threshold} · 已解锁{" "}
                          {item.unlockCount} 人
                          {item.description ? ` · ${item.description}` : ""}
                        </p>
                      </div>
                    )}

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {editing ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveEdit(item)}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-60"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditId(null)}
                            className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs transition hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void openDetail(item)}
                            className={secondaryButtonClass + " px-3 py-1.5 text-xs"}
                          >
                            明细 {item.unlockCount}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggle(item)}
                            className={secondaryButtonClass + " px-3 py-1.5 text-xs"}
                          >
                            {item.enabled ? "停用" : "启用"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditId(item.id);
                              setEditName(item.name);
                              setEditDescription(item.description);
                              setEditIcon(item.icon);
                              setEditMetric(item.metric);
                              setEditThreshold(String(item.threshold));
                            }}
                            className={secondaryButtonClass + " px-3 py-1.5 text-xs"}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(item)}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-rose-600 transition hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
                          >
                            删除
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {detailLoading ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 text-sm text-white">
          正在加载解锁明细…
        </div>
      ) : null}

      {detail ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="成就解锁明细"
          onClick={() => setDetail(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] dark:bg-[#1c1c1e]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-neutral-400">已解锁 {detail.unlockedCount} 人</p>
                <h2 className="mt-1 text-[17px] font-semibold">{detail.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="关闭"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-black/[0.05] text-neutral-500 transition hover:bg-black/[0.08] dark:bg-white/10 dark:text-neutral-300"
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl bg-black/[0.025] p-3 dark:bg-white/[0.04]">
              <div className="min-w-0 flex-1">
                <label htmlFor="achievement-grant" className="mb-1 block text-[11px] text-neutral-500 dark:text-neutral-400">
                  手动发放
                </label>
                <select
                  id="achievement-grant"
                  value={grantDeveloperId}
                  onChange={(event) => setGrantDeveloperId(event.target.value)}
                  className="input-apple h-9 w-full"
                >
                  <option value="">选择开发者</option>
                  {activeDevelopers.map((developer) => (
                    <option key={developer.id} value={developer.id}>
                      {developer.displayName || developer.username}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={granting}
                onClick={() => void handleGrant()}
                className={primaryButtonClass + " h-9 px-4 text-xs"}
              >
                {granting ? "发放中…" : "发放"}
              </button>
            </div>

            {detail.developers.length === 0 ? (
              <p className="mt-6 text-center text-sm text-neutral-500 dark:text-neutral-400">
                还没有开发者解锁该成就。
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                {detail.developers.map((developer) => (
                  <li key={developer.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">
                        {developer.displayName || developer.username}
                        {developer.manual ? (
                          <span className="ml-2 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                            手动
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        @{developer.username} · {formatDateTime(developer.unlockedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revokingId === developer.id}
                      onClick={() => void handleRevoke(developer.id)}
                      className="shrink-0 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] text-rose-600 transition hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
                    >
                      收回
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-4 border-t border-black/[0.06] pt-3 text-[11px] leading-5 text-neutral-400 dark:border-white/10">
              收回仅删除解锁记录；若该开发者指标仍然达标，下次进入后台时会再次自动解锁。
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
