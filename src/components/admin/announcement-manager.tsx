"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  AdminAnnouncementItem,
  AnnouncementReadDetail,
  AnnouncementStyle,
} from "@/lib/announcements";
import { ANNOUNCEMENT_STYLE_LABEL } from "@/lib/announcements";

/** 样式选项 */
const STYLE_OPTIONS: AnnouncementStyle[] = ["MARQUEE", "CAROUSEL", "CARD"];

/** 样式徽标配色 */
const STYLE_CHIP: Record<AnnouncementStyle, string> = {
  MARQUEE: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  CAROUSEL: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  CARD: "bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300",
};

/**
 * 格式化时间。
 * @param value ISO 时间
 * @returns 本地日期时间
 */
function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * 判断样式是否合法。
 * @param value 样式字符串
 * @returns 是否为支持的样式
 */
function isStyle(value: string): value is AnnouncementStyle {
  return STYLE_OPTIONS.includes(value as AnnouncementStyle);
}

/**
 * 公告管理：发布、编辑、启停、删除与已读统计。
 * @param props.items 公告列表
 * @param props.totalDevelopers 有效开发者总数
 * @returns 公告管理面板
 */
export function AnnouncementManager({
  items,
  totalDevelopers,
}: {
  items: AdminAnnouncementItem[];
  totalDevelopers: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [style, setStyle] = useState<AnnouncementStyle>("MARQUEE");
  const [active, setActive] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AnnouncementReadDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  /**
   * 重置表单并退出编辑状态。
   * @returns 无
   */
  function resetForm(): void {
    setTitle("");
    setContent("");
    setStyle("MARQUEE");
    setActive(true);
    setEditingId(null);
  }

  /**
   * 读取接口错误文案。
   * @param payload 接口返回体
   * @param fallback 默认文案
   * @returns 错误提示
   */
  function errorMessage(payload: unknown, fallback: string): string {
    if (payload && typeof payload === "object" && "error" in payload) {
      const error = (payload as { error?: { message?: string } }).error;
      if (error?.message) return error.message;
    }
    return fallback;
  }

  /**
   * 新建或保存公告。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch(
        editingId ? `/api/admin/announcements/${editingId}` : "/api/admin/announcements",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: title.trim(), content: content.trim(), style, active }),
        },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage({ type: "error", text: errorMessage(payload, "保存失败，请稍后重试") });
        return;
      }
      setMessage({ type: "ok", text: editingId ? "公告已更新" : "公告已发布，开发者后台将立即展示" });
      resetForm();
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "网络异常，请稍后重试" });
    } finally {
      setSaving(false);
    }
  }

  /**
   * 载入公告到表单进行编辑。
   * @param item 公告条目
   * @returns 无
   */
  function startEdit(item: AdminAnnouncementItem): void {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setStyle(isStyle(item.style) ? item.style : "MARQUEE");
    setActive(item.active);
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * 启用或停用公告。
   * @param item 公告条目
   * @returns 无
   */
  async function toggleActive(item: AdminAnnouncementItem): Promise<void> {
    setBusyId(item.id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/announcements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !item.active }),
      });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        setMessage({ type: "error", text: errorMessage(payload, "操作失败") });
        return;
      }
      setMessage({ type: "ok", text: item.active ? "公告已停用" : "公告已启用" });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "网络异常，请稍后重试" });
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 删除公告。
   * @param item 公告条目
   * @returns 无
   */
  async function handleDelete(item: AdminAnnouncementItem): Promise<void> {
    if (!window.confirm(`确定删除公告「${item.title}」？已读记录会一并删除。`)) return;
    setBusyId(item.id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/announcements/${item.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        setMessage({ type: "error", text: errorMessage(payload, "删除失败") });
        return;
      }
      if (detailId === item.id) {
        setDetailId(null);
        setDetail(null);
      }
      setMessage({ type: "ok", text: "公告已删除" });
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "网络异常，请稍后重试" });
    } finally {
      setBusyId(null);
    }
  }

  /**
   * 展开或收起公告已读明细。
   * @param item 公告条目
   * @returns 无
   */
  async function toggleDetail(item: AdminAnnouncementItem): Promise<void> {
    if (detailId === item.id) {
      setDetailId(null);
      setDetail(null);
      return;
    }

    setDetailId(item.id);
    setDetail(null);
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/admin/announcements/${item.id}/reads`);
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage({ type: "error", text: errorMessage(payload, "已读详情加载失败") });
        setDetailId(null);
        return;
      }
      setDetail(payload as AnnouncementReadDetail);
    } catch {
      setMessage({ type: "error", text: "网络异常，请稍后重试" });
      setDetailId(null);
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="grid items-start gap-5">
      <form onSubmit={handleSubmit} className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{editingId ? "编辑公告" : "发布公告"}</h2>
          <span className="text-[11px] text-neutral-400">
            当前 {totalDevelopers} 位有效开发者
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
          公告会显示在开发者后台首页，可按跑马灯、轮播卡片或普通横幅展示；开发者查看后可标记已读。
        </p>

        <div className="mt-4 grid gap-3">
          <div>
            <label htmlFor="announcement-title" className="mb-1.5 block text-xs font-medium text-neutral-500 dark:text-neutral-400">
              标题 <span className="text-rose-500">*</span>
            </label>
            <input
              id="announcement-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              required
              placeholder="例如：客户端 1.0.5 发布，请及时更新"
              className="input-apple h-10 w-full"
            />
          </div>
          <div>
            <label htmlFor="announcement-content" className="mb-1.5 block text-xs font-medium text-neutral-500 dark:text-neutral-400">
              内容
            </label>
            <textarea
              id="announcement-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="补充说明、生效时间或操作指引，可换行"
              className="input-apple w-full resize-y py-2.5"
            />
            <p className="mt-1 text-right text-[11px] text-neutral-400">{content.length}/2000</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="announcement-style" className="mb-1.5 block text-xs font-medium text-neutral-500 dark:text-neutral-400">
                展示样式
              </label>
              <select
                id="announcement-style"
                value={style}
                onChange={(event) => setStyle(event.target.value as AnnouncementStyle)}
                className="input-apple h-10 w-full"
              >
                {STYLE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {ANNOUNCEMENT_STYLE_LABEL[option]}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-end gap-2 pb-2.5 text-xs text-neutral-600 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="size-4 accent-brand"
              />
              立即启用并在开发者后台展示
            </label>
          </div>
        </div>

        {message ? (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3 py-2 text-xs ${
              message.type === "ok"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
            }`}
          >
            {message.text}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className="btn-primary h-10 px-4">
            {saving ? "保存中…" : editingId ? "保存修改" : "发布公告"}
          </button>
          {editingId ? (
            <button type="button" onClick={resetForm} className="btn-secondary h-10 px-4">
              取消编辑
            </button>
          ) : null}
        </div>
      </form>

      <section className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">公告列表</h2>
          <span className="text-[11px] text-neutral-400">共 {items.length} 条</span>
        </div>

        {items.length === 0 ? (
          <p className="mt-6 rounded-xl bg-black/[0.02] px-4 py-8 text-center text-xs text-neutral-500 dark:bg-white/[0.04] dark:text-neutral-400">
            还没有公告，填写上方表单发布第一条。
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((item) => {
              const itemStyle = isStyle(item.style) ? item.style : "CARD";
              const percent = totalDevelopers > 0 ? Math.round((item.readCount / totalDevelopers) * 100) : 0;
              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-black/[0.06] p-4 dark:border-white/10"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        item.active
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-neutral-100 text-neutral-500 dark:bg-white/10 dark:text-neutral-400"
                      }`}
                    >
                      {item.active ? "展示中" : "已停用"}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STYLE_CHIP[itemStyle]}`}>
                      {ANNOUNCEMENT_STYLE_LABEL[itemStyle]}
                    </span>
                    <span className="ml-auto text-[11px] text-neutral-400">{formatTime(item.createdAt)}</span>
                  </div>

                  <h3 className="mt-2 text-sm font-semibold">{item.title}</h3>
                  {item.content ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-5 whitespace-pre-line text-neutral-500 dark:text-neutral-400">
                      {item.content}
                    </p>
                  ) : null}

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span>
                        已读 {item.readCount} / {totalDevelopers}
                      </span>
                      <span className="tabular-nums">{percent}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-brand transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleDetail(item)}
                      className="btn-secondary h-8 px-3 text-xs"
                    >
                      {detailId === item.id ? "收起详情" : "已读详情"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="btn-secondary h-8 px-3 text-xs"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleActive(item)}
                      disabled={busyId === item.id}
                      className="btn-secondary h-8 px-3 text-xs"
                    >
                      {item.active ? "停用" : "启用"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item)}
                      disabled={busyId === item.id}
                      className="btn-secondary h-8 px-3 text-xs text-rose-600 dark:text-rose-300"
                    >
                      删除
                    </button>
                  </div>

                  {detailId === item.id ? (
                    <div className="mt-3 rounded-xl bg-black/[0.02] p-3 dark:bg-white/[0.04]">
                      {detailLoading ? (
                        <p className="py-3 text-center text-xs text-neutral-400">正在加载已读详情…</p>
                      ) : detail ? (
                        <>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span>已读 {detail.readCount}</span>
                            <span>未读 {detail.unreadCount}</span>
                            <span>共 {detail.total} 人</span>
                          </div>
                          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                            {detail.developers.map((developer) => (
                              <div
                                key={developer.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-[11px] dark:bg-white/[0.04]"
                              >
                                <span className="min-w-0 truncate">
                                  {developer.displayName || developer.username}
                                  <span className="ml-1 text-neutral-400">@{developer.username}</span>
                                </span>
                                <span
                                  className={
                                    developer.readAt
                                      ? "shrink-0 text-emerald-600 dark:text-emerald-300"
                                      : "shrink-0 text-neutral-400"
                                  }
                                >
                                  {developer.readAt ? formatTime(developer.readAt) : "未读"}
                                </span>
                              </div>
                            ))}
                          </div>
                          {detail.developers.length === 0 ? (
                            <p className="py-2 text-center text-xs text-neutral-400">暂无有效开发者</p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
