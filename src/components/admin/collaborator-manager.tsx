"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/select";
import { errorMessageOf } from "./ui";

/** 协作者条目，与服务端返回结构一致 */
interface CollaboratorItem {
  id: string;
  developerId: string;
  username: string;
  displayName: string;
  role: "EDITOR" | "VIEWER";
  createdAt: string;
}

/** 可指派的开发者选项 */
interface DeveloperOption {
  id: string;
  username: string;
  displayName: string;
}

/**
 * 应用协作者管理：列出协作者、添加开发者并调整编辑/只读角色。
 * @param props.appId 应用 ID
 * @param props.apiBase 应用接口前缀，管理员为 /api/admin/apps，开发者为 /api/dev/apps
 * @param props.developerOptions 可选的开发者列表；未提供时改为输入用户名
 * @param props.canManage 当前用户是否有权管理协作者
 * @returns 协作者管理卡片
 */
export function CollaboratorManager({
  appId,
  apiBase = "/api/admin/apps",
  developerOptions = [],
  canManage = true,
}: {
  appId: string;
  apiBase?: string;
  developerOptions?: DeveloperOption[];
  canManage?: boolean;
}) {
  const base = `${apiBase}/${appId}/collaborators`;
  const [items, setItems] = useState<CollaboratorItem[]>([]);
  const [developer, setDeveloper] = useState("");
  const [role, setRole] = useState<"EDITOR" | "VIEWER">("EDITOR");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  /**
   * 拉取当前应用的协作者列表。
   * @returns 无
   */
  async function load(): Promise<void> {
    try {
      const response = await fetch(base, { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessageOf(payload, "加载协作者失败"));
        return;
      }
      setItems(Array.isArray(payload?.collaborators) ? payload.collaborators : []);
      setError("");
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // 首次进入时异步拉取列表，状态更新发生在 await 之后
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 添加协作者或更新已有协作者角色。
   * @param target 开发者 ID 或用户名
   * @param nextRole 目标角色
   * @returns 无
   */
  async function save(target: string, nextRole: "EDITOR" | "VIEWER"): Promise<void> {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ developer: target, role: nextRole }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessageOf(payload, "保存协作者失败"));
        return;
      }
      setNotice("协作者已更新");
      await load();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  /**
   * 移除协作者。
   * @param target 开发者 ID 或用户名
   * @returns 无
   */
  async function remove(target: string): Promise<void> {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${base}?developer=${encodeURIComponent(target)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        setError(errorMessageOf(payload, "移除协作者失败"));
        return;
      }
      setNotice("协作者已移除");
      await load();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  /**
   * 添加选中的开发者。
   * @returns 无
   */
  async function addSelected(): Promise<void> {
    const target = developer.trim();
    if (!target) {
      setError("请选择或填写开发者");
      return;
    }
    await save(target, role);
    setDeveloper("");
  }

  return (
    <section className="surface p-5">
      <h2 className="text-sm font-semibold">协作者</h2>
      <p className="mt-1 text-xs leading-5 text-ink-muted">
        被授权的开发者可在开发者门户看到此应用；编辑者可发布版本与修改资料，只读协作者仅能查看。
      </p>

      {canManage ? (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[180px] flex-1">
            <span className="mb-1.5 block text-sm font-medium">开发者</span>
            {developerOptions.length > 0 ? (
              <Select
                value={developer}
                onChange={setDeveloper}
                placeholder="选择开发者"
                options={developerOptions.map((option) => ({
                  value: option.id,
                  label: option.displayName
                    ? `${option.displayName}（${option.username}）`
                    : option.username,
                }))}
              />
            ) : (
              <input
                className="input-apple"
                value={developer}
                onChange={(event) => setDeveloper(event.target.value)}
                placeholder="输入开发者账户名"
                maxLength={32}
              />
            )}
          </label>
          <label>
            <span className="mb-1.5 block text-sm font-medium">角色</span>
            <Select
              value={role}
              onChange={(next) => setRole(next === "VIEWER" ? "VIEWER" : "EDITOR")}
              options={[
                { value: "EDITOR", label: "编辑者" },
                { value: "VIEWER", label: "只读" },
              ]}
            />
          </label>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void addSelected()}
            disabled={pending}
          >
            {pending ? "处理中…" : "添加"}
          </button>
        </div>
      ) : null}

      {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}
      {notice && !error ? <p className="mt-3 text-xs text-emerald-700">{notice}</p> : null}

      <div className="mt-4 space-y-2">
        {loading ? (
          <p className="text-xs text-ink-muted">加载中…</p>
        ) : items.length === 0 ? (
          <p className="rounded-[11px] border border-dashed border-hairline px-4 py-6 text-center text-xs text-ink-muted">
            暂无协作者，添加后其他开发者即可共同维护该应用。
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-hairline px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium">
                  {item.displayName || item.username}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{item.username}</p>
              </div>
              {canManage ? (
                <div className="flex shrink-0 items-center gap-2">
                  <Select
                    value={item.role}
                    onChange={(next) =>
                      void save(item.developerId, next === "VIEWER" ? "VIEWER" : "EDITOR")
                    }
                    options={[
                      { value: "EDITOR", label: "编辑者" },
                      { value: "VIEWER", label: "只读" },
                    ]}
                    className="w-28"
                  />
                  <button
                    type="button"
                    className="rounded-full bg-danger-soft px-3 py-1 text-[11px] font-medium text-danger transition hover:bg-danger-soft-strong"
                    onClick={() => void remove(item.developerId)}
                    disabled={pending}
                  >
                    移除
                  </button>
                </div>
              ) : (
                <span className="rounded-full bg-parchment px-2.5 py-1 text-[11px] text-ink-muted">
                  {item.role === "VIEWER" ? "只读" : "编辑者"}
                </span>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
