"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConfirm, useToast } from "@/components/ui/feedback";
import type { AppSectionDto } from "@/server/services/section.service";
import { errorMessageOf, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./ui";

/** 分区模式文案 */
const MODE_LABEL: Record<AppSectionDto["mode"], string> = {
  RELEASE: "安装包应用",
  WEB: "网页作品",
};

/** 安装包类型文案 */
const ARTIFACT_LABEL: Record<AppSectionDto["artifact"], string> = {
  APK: "APK",
  IPA: "IPA",
  HAP: "HAP",
  NONE: "无安装包",
};

/**
 * 分区管理：新增、改名、切换模式、启用停用、排序与删除。
 * @param props.sections 分区列表（含停用与各分区应用数量）
 * @returns 管理面板
 */
export function SectionManager({ sections }: { sections: AppSectionDto[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();

  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<AppSectionDto["mode"]>("RELEASE");
  const [artifact, setArtifact] = useState<AppSectionDto["artifact"]>("APK");
  const [creating, setCreating] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editMode, setEditMode] = useState<AppSectionDto["mode"]>("RELEASE");
  const [editArtifact, setEditArtifact] = useState<AppSectionDto["artifact"]>("APK");
  const [busyId, setBusyId] = useState<string | null>(null);

  /**
   * 提交新分区。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleCreate(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setCreating(true);
    try {
      const response = await fetch("/api/admin/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: key.trim().toUpperCase(),
          name: name.trim(),
          mode,
          artifact: mode === "WEB" ? "NONE" : artifact,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "创建分区失败"));
        return;
      }
      toast.success("分区已创建");
      setKey("");
      setName("");
      setMode("RELEASE");
      setArtifact("APK");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setCreating(false);
    }
  }

  /**
   * 更新分区字段。
   * @param id 分区 ID
   * @param patch 待更新字段
   * @param successMessage 成功提示
   * @returns 是否成功
   */
  async function patchSection(
    id: string,
    patch: Record<string, unknown>,
    successMessage: string,
  ): Promise<boolean> {
    const response = await fetch(`/api/admin/sections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      toast.error(errorMessageOf(data, "更新分区失败"));
      return false;
    }
    toast.success(successMessage);
    router.refresh();
    return true;
  }

  /**
   * 保存行内编辑的名称、分发方式与安装包类型。
   * @param section 分区
   * @returns 无
   */
  async function handleSaveEdit(section: AppSectionDto): Promise<void> {
    if (!editName.trim()) {
      toast.error("分区名称不能为空");
      return;
    }
    setBusyId(section.id);
    const success = await patchSection(
      section.id,
      {
        name: editName.trim(),
        mode: editMode,
        artifact: editMode === "WEB" ? "NONE" : editArtifact,
      },
      "分区已更新",
    );
    if (success) setEditId(null);
    setBusyId(null);
  }

  /**
   * 切换启用状态。
   * @param section 分区
   * @returns 无
   */
  async function handleToggle(section: AppSectionDto): Promise<void> {
    setBusyId(section.id);
    await patchSection(
      section.id,
      { enabled: !section.enabled },
      section.enabled ? "分区已停用" : "分区已启用",
    );
    setBusyId(null);
  }

  /**
   * 上移或下移后提交完整顺序，服务端单事务写入。
   * @param index 当前下标
   * @param direction 上移或下移
   * @returns 无
   */
  async function handleMove(index: number, direction: -1 | 1): Promise<void> {
    const targetIndex = index + direction;
    if (!sections[targetIndex]) return;
    const ordered = [...sections];
    const [moved] = ordered.splice(index, 1);
    if (!moved) return;
    ordered.splice(targetIndex, 0, moved);

    setBusyId(moved.id);
    try {
      const response = await fetch("/api/admin/sections/order", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ordered.map((section) => section.id) }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "排序失败，请稍后重试"));
        return;
      }
      toast.success("排序已更新");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 删除分区；分区下仍有应用时后端会拒绝。
   * @param section 分区
   * @returns 无
   */
  async function handleDelete(section: AppSectionDto): Promise<void> {
    const confirmed = await confirm({
      title: `删除分区「${section.name}」`,
      description:
        section.appCount > 0
          ? `该分区下仍有 ${section.appCount} 个应用，需先迁移或删除这些应用。`
          : "删除后不可恢复，历史应用不受影响。",
      confirmText: "删除",
      danger: true,
    });
    if (!confirmed) return;

    setBusyId(section.id);
    try {
      const response = await fetch(`/api/admin/sections/${section.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "删除分区失败"));
        return;
      }
      toast.success("分区已删除");
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="surface p-5">
        <h2 className="mb-1 text-sm font-semibold">新增分区</h2>
        <p className="mb-4 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
          分区决定应用是否有安装包与版本；后续接入 iOS、鸿蒙等平台时可在此新增。IPA / HAP
          为后续平台预留，暂不支持安装包上传与版本发布。
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="section-key" className={labelClass}>
              分区标识
            </label>
            <input
              id="section-key"
              required
              maxLength={24}
              value={key}
              onChange={(event) => setKey(event.target.value.toUpperCase())}
              className={inputClass}
              placeholder="例如 IOS"
            />
            <p className="mt-1 text-[11px] text-neutral-400">分区标识创建后不可修改</p>
          </div>
          <div>
            <label htmlFor="section-name" className={labelClass}>
              展示名称
            </label>
            <input
              id="section-name"
              required
              maxLength={20}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
              placeholder="例如 iOS 应用"
            />
          </div>
          <div>
            <label htmlFor="section-mode" className={labelClass}>
              分发方式
            </label>
            <select
              id="section-mode"
              value={mode}
              onChange={(event) => {
                const next = event.target.value as AppSectionDto["mode"];
                setMode(next);
                setArtifact(next === "WEB" ? "NONE" : artifact === "NONE" ? "APK" : artifact);
              }}
              className={inputClass}
            >
              <option value="RELEASE">安装包应用（含版本与包名）</option>
              <option value="WEB">网页作品（仅访问链接）</option>
            </select>
          </div>
          {mode === "RELEASE" ? (
            <div>
              <label htmlFor="section-artifact" className={labelClass}>
                安装包类型
              </label>
              <select
                id="section-artifact"
                value={artifact}
                onChange={(event) =>
                  setArtifact(event.target.value as AppSectionDto["artifact"])
                }
                className={inputClass}
              >
                <option value="APK">APK（已支持）</option>
                <option value="IPA">IPA（预留）</option>
                <option value="HAP">HAP（预留）</option>
              </select>
            </div>
          ) : null}
          <div className="flex items-end">
            <button type="submit" disabled={creating} className={`${primaryButtonClass} w-full`}>
              {creating ? "创建中…" : "新增分区"}
            </button>
          </div>
        </div>
      </form>

      <section className="surface overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/10">
          <div>
            <h2 className="text-sm font-semibold">已有分区</h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              停用后不再出现在新建应用与前台筛选中，已有应用不受影响。
            </p>
          </div>
          <span className="shrink-0 text-xs text-neutral-400">共 {sections.length} 个</span>
        </div>

        {sections.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
            还没有分区，请先新增一个。
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
            {sections.map((section, index) => {
              const editing = editId === section.id;
              const busy = busyId === section.id;
              return (
                <li key={section.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-lg bg-black/[0.05] px-2 py-1 font-mono text-[11px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                      {section.key}
                    </span>

                    {editing ? (
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <input
                          value={editName}
                          maxLength={20}
                          onChange={(event) => setEditName(event.target.value)}
                          className="input-apple h-9 w-40"
                          aria-label="分区名称"
                        />
                        <select
                          value={editMode}
                          onChange={(event) => {
                            const next = event.target.value as AppSectionDto["mode"];
                            setEditMode(next);
                            setEditArtifact(
                              next === "WEB"
                                ? "NONE"
                                : editArtifact === "NONE"
                                  ? "APK"
                                  : editArtifact,
                            );
                          }}
                          disabled={section.appCount > 0}
                          className="input-apple h-9 w-40 disabled:opacity-60"
                          aria-label="分发方式"
                        >
                          <option value="RELEASE">安装包应用</option>
                          <option value="WEB">网页作品</option>
                        </select>
                        {editMode === "RELEASE" ? (
                          <select
                            value={editArtifact}
                            onChange={(event) =>
                              setEditArtifact(event.target.value as AppSectionDto["artifact"])
                            }
                            disabled={section.appCount > 0}
                            className="input-apple h-9 w-36 disabled:opacity-60"
                            aria-label="安装包类型"
                          >
                            <option value="APK">APK（已支持）</option>
                            <option value="IPA">IPA（预留）</option>
                            <option value="HAP">HAP（预留）</option>
                          </select>
                        ) : null}
                        {section.appCount > 0 ? (
                          <span className="text-[11px] text-neutral-400">
                            已有应用，分发方式与安装包类型不可修改
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span className="truncate">{section.name}</span>
                          {!section.enabled ? (
                            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                              已停用
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {MODE_LABEL[section.mode]}
                          {section.mode === "RELEASE"
                            ? ` · ${ARTIFACT_LABEL[section.artifact]}`
                            : ""}{" "}
                          · {section.appCount} 个应用
                        </p>
                      </div>
                    )}

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {editing ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveEdit(section)}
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
                            disabled={index === 0 || busy}
                            onClick={() => void handleMove(index, -1)}
                            className="rounded-lg border border-neutral-200 px-2 py-1 text-xs transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
                            aria-label="上移"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={index === sections.length - 1 || busy}
                            onClick={() => void handleMove(index, 1)}
                            className="rounded-lg border border-neutral-200 px-2 py-1 text-xs transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
                            aria-label="下移"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggle(section)}
                            className={secondaryButtonClass + " px-3 py-1.5 text-xs"}
                          >
                            {section.enabled ? "停用" : "启用"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditId(section.id);
                              setEditName(section.name);
                              setEditMode(section.mode);
                              setEditArtifact(section.artifact);
                            }}
                            className={secondaryButtonClass + " px-3 py-1.5 text-xs"}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(section)}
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
    </div>
  );
}
