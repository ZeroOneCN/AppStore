"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DownloadButton } from "@/components/download-button";
import { useConfirm, useToast } from "@/components/ui/feedback";
import { formatBytes, formatDateTime } from "@/lib/format";
import { PublishWizard } from "./publish-wizard";
import type { AdminReleaseData } from "./types";
import { errorMessageOf } from "./ui";

/** 版本状态文案 */
const STATUS_LABEL: Record<AdminReleaseData["status"], string> = {
  DRAFT: "草稿",
  PUBLISHED: "已发布",
  ARCHIVED: "已归档",
};

/** 版本状态样式 */
const STATUS_STYLE: Record<AdminReleaseData["status"], string> = {
  DRAFT: "bg-parchment text-ink-muted",
  PUBLISHED: "bg-brand-soft text-brand",
  ARCHIVED: "bg-[#fff9ec] text-[#8a6100]",
};

/** 版本操作类型 */
type ReleaseAction = "publish" | "set-current" | "archive";

/** 一键清理时保留的最新版本数，与服务端 RELEASE_KEEP_LATEST 保持一致 */
const KEEP_LATEST = 10;

/**
 * 更新日志展示：默认按行数折叠，内容超出时提供展开/收起。
 * @param props.text 日志正文
 * @param props.lines 折叠时展示的行数
 * @param props.className 正文样式
 * @param props.toggleClassName 展开按钮样式
 * @returns 日志正文与展开按钮
 */
function CollapsibleChangelog({
  text,
  lines,
  className,
  toggleClassName,
}: {
  text: string;
  lines: number;
  className: string;
  toggleClassName: string;
}) {
  const [expanded, setExpanded] = useState(false);
  // 按换行数或字符数粗略判断是否需要折叠，避免为每一行挂测量逻辑
  const collapsible = text.split("\n").length > lines || text.length > lines * 32;
  const clamped = expanded ? "" : lines <= 2 ? "line-clamp-2" : "line-clamp-4";

  return (
    <div className="min-w-0">
      <p className={`whitespace-pre-line ${clamped} ${className}`}>{text}</p>
      {collapsible ? (
        <button type="button" onClick={() => setExpanded((prev) => !prev)} className={toggleClassName}>
          {expanded ? "收起" : "展开全文"}
        </button>
      ) : null}
    </div>
  );
}

/**
 * 版本管理：当前版本概览、三步发布向导、待发布草稿与版本历史。
 * @param props.appId 应用 ID
 * @param props.sectionMode 所属分区的分发方式
 * @param props.releases 版本列表
 * @param props.versionUsage 各版本近 30 天活跃设备数，键为 versionCode
 * @param props.apiBase 接口前缀，默认管理员接口
 * @param props.appIconUrl 当前应用图标，用于图标选择时保留原图
 * @param props.appUrl 应用前台页面地址，发布成功后可跳转
 * @param props.showDownload 是否展示下载按钮
 * @returns 版本管理界面
 */
export function ReleaseManager({
  appId,
  sectionMode,
  releases,
  versionUsage = {},
  apiBase = "/api/admin",
  appIconUrl,
  appUrl,
  showDownload = false,
}: {
  appId: string;
  sectionMode: "RELEASE" | "WEB";
  releases: AdminReleaseData[];
  versionUsage?: Record<string, { devices: number; share: number; suggestRetire: boolean }>;
  apiBase?: string;
  appIconUrl?: string | null;
  appUrl?: string | null;
  showDownload?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [acting, setActing] = useState<string | null>(null);
  const [pruning, setPruning] = useState(false);

  const currentRelease = releases.find((release) => release.isCurrent) ?? null;
  const drafts = releases.filter((release) => release.status === "DRAFT");
  const publishedCount = releases.filter((release) => release.status === "PUBLISHED").length;
  // 上一已发布版本：用于一键回滚，取版本号低于当前版本的最新一条
  const previousRelease = currentRelease
    ? releases.find(
        (release) =>
          release.status === "PUBLISHED" &&
          !release.isCurrent &&
          release.versionCode < currentRelease.versionCode,
      ) ?? null
    : null;

  /**
   * 删除历史版本（当前版本禁止删除）。
   * @param releaseId 版本 ID
   * @param versionName 版本名称，用于确认提示
   * @returns 无
   */
  async function handleDelete(releaseId: string, versionName: string): Promise<void> {
    const confirmed = await confirm({
      title: `删除 v${versionName}`,
      description: "安装包文件会一并删除，且不可恢复。",
      confirmText: "删除",
      danger: true,
    });
    if (!confirmed) return;

    setActing(`${releaseId}:delete`);
    try {
      const response = await fetch(`${apiBase}/releases/${releaseId}`, { method: "DELETE" });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        toast.error(errorMessageOf(data, "删除失败，请稍后重试"));
        return;
      }
      toast.success("已删除该版本");
      router.refresh();
    } catch {
      toast.error("网络异常，删除失败");
    } finally {
      setActing(null);
    }
  }

  /**
   * 执行发布、设为当前或归档操作。
   * @param releaseId 版本 ID
   * @param action 操作类型
   * @returns 无
   */
  async function runAction(releaseId: string, action: ReleaseAction): Promise<void> {
    if (action === "archive") {
      const confirmed = await confirm({
        title: "归档版本",
        description: "归档后该版本不能再设为当前版本，历史下载链接仍有效。",
        confirmText: "归档",
      });
      if (!confirmed) return;
    }

    setActing(`${releaseId}:${action}`);
    try {
      const response = await fetch(`${apiBase}/releases/${releaseId}/${action}`, { method: "POST" });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "操作失败，请稍后重试"));
        return;
      }
      toast.success(
        action === "publish" ? "已发布并设为当前版本" : action === "set-current" ? "已切换为当前版本" : "已归档该版本",
      );
      router.refresh();
    } catch {
      toast.error("网络异常，操作失败");
    } finally {
      setActing(null);
    }
  }

  /**
   * 调整版本的发布通道与灰度放量。
   * @param releaseId 版本 ID
   * @param patch 需要更新的字段
   * @returns 无
   */
  async function updateStrategy(
    releaseId: string,
    patch: { channel?: "stable" | "beta"; rolloutPercent?: number },
  ): Promise<void> {
    setActing(`${releaseId}:strategy`);
    try {
      const response = await fetch(`${apiBase}/releases/${releaseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "更新发布策略失败"));
        return;
      }
      toast.success("发布策略已更新");
      router.refresh();
    } catch {
      toast.error("网络异常，操作失败");
    } finally {
      setActing(null);
    }
  }

  /**
   * 一键清理历史版本：保留最新 10 个与当前版本，其余记录及服务器文件永久删除。
   * @returns 无
   */
  async function handlePrune(): Promise<void> {
    const confirmed = await confirm({
      title: "清理历史版本",
      description: `将保留最新 ${KEEP_LATEST} 个版本和当前线上版本，其余 ${Math.max(
        0,
        releases.length - KEEP_LATEST,
      )} 个版本的记录与服务器上的安装包文件会被永久删除，不可恢复。`,
      confirmText: "永久删除",
      danger: true,
    });
    if (!confirmed) return;

    setPruning(true);
    try {
      const response = await fetch(`${apiBase}/apps/${appId}/releases/prune`, { method: "POST" });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "清理失败，请稍后重试"));
        return;
      }

      const result = data as {
        removed?: number;
        freedBytes?: number;
        failed?: Array<{ versionName: string }>;
      };
      const removed = result.removed ?? 0;
      if (removed === 0) {
        toast.success(`当前共 ${releases.length} 个版本，无需清理`);
      } else {
        toast.success(
          `已永久删除 ${removed} 个旧版本，释放 ${formatBytes(result.freedBytes ?? 0)}`,
        );
      }
      if (result.failed && result.failed.length > 0) {
        toast.error(
          `${result.failed.length} 个版本的文件删除失败，记录已保留，请检查存储目录权限`,
        );
      }
      router.refresh();
    } catch {
      toast.error("网络异常，清理失败");
    } finally {
      setPruning(false);
    }
  }

  /**
   * 回滚到上一个已发布版本，前台下载与更新检查立即切换。
   * @returns 无
   */
  async function handleRollback(): Promise<void> {
    if (!previousRelease) return;
    const confirmed = await confirm({
      title: `回滚到 v${previousRelease.versionName}`,
      description: "前台下载与更新检查会立即切换到该版本。",
      confirmText: "确认回滚",
    });
    if (!confirmed) return;
    await runAction(previousRelease.id, "set-current");
  }

  return (
    <div className="space-y-5">
      {/* 当前线上版本与发布新版本合并为同一区块：左栏概览线上版本，右栏三步发布向导 */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-3">
          {currentRelease ? (
            <div className="tile-dark p-5">
              <p className="text-xs font-medium text-white/70">当前线上版本</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">v{currentRelease.versionName}</p>
              <p className="mt-1 text-xs leading-5 text-white/60">
                版本号 {currentRelease.versionCode} · {formatBytes(currentRelease.fileSize)}
              </p>
              {currentRelease.publishedAt ? (
                <p className="text-xs leading-5 text-white/60">
                  发布于 {formatDateTime(currentRelease.publishedAt)}
                </p>
              ) : null}

              <div className="mt-3 border-t border-white/20 pt-3">
                <p className="text-[10px] text-white/60">发布策略</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {(["stable", "beta"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => void updateStrategy(currentRelease.id, { channel: item })}
                      disabled={acting === `${currentRelease.id}:strategy`}
                      className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                        currentRelease.channel === item
                          ? "bg-white text-ink"
                          : "bg-white/10 text-white/75 hover:bg-white/20"
                      }`}
                    >
                      {item === "stable" ? "正式通道" : "测试通道"}
                    </button>
                  ))}
                  <span className="mx-0.5 h-4 w-px bg-white/20" />
                  {[10, 50, 100].map((percent) => (
                    <button
                      key={percent}
                      type="button"
                      onClick={() =>
                        void updateStrategy(currentRelease.id, { rolloutPercent: percent })
                      }
                      disabled={acting === `${currentRelease.id}:strategy`}
                      className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                        currentRelease.rolloutPercent === percent
                          ? "bg-white text-ink"
                          : "bg-white/10 text-white/75 hover:bg-white/20"
                      }`}
                    >
                      {percent === 100 ? "全量" : `${percent}%`}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] leading-4 text-white/50">
                  {currentRelease.channel === "beta" ? "测试通道" : "正式通道"} ·{" "}
                  {currentRelease.rolloutPercent >= 100
                    ? "全量推送"
                    : `灰度 ${currentRelease.rolloutPercent}%`}
                </p>
              </div>

              {currentRelease.changelog ? (
                <div className="mt-3 border-t border-white/20 pt-3">
                  <CollapsibleChangelog
                    text={currentRelease.changelog}
                    lines={4}
                    className="text-[13px] leading-6 text-white/80"
                    toggleClassName="mt-1.5 text-[11px] text-white/70 underline underline-offset-2 transition hover:text-white"
                  />
                </div>
              ) : null}

              {showDownload || previousRelease ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {previousRelease ? (
                    <button
                      type="button"
                      onClick={() => void handleRollback()}
                      disabled={acting === `${previousRelease.id}:set-current`}
                      className="btn-on-dark btn-sm"
                    >
                      回滚到 v{previousRelease.versionName}
                    </button>
                  ) : null}
                  {showDownload ? (
                    <DownloadButton releaseId={currentRelease.id} label="下载当前版本" variant="ghost" />
                  ) : null}
                </div>
              ) : null}

              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-white/20 pt-3 text-center">
                <div>
                  <dt className="text-[10px] text-white/60">全部版本</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{releases.length}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-white/60">已发布</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{publishedCount}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-white/60">草稿</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{drafts.length}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="rounded-[18px] border border-dashed border-hairline px-5 py-6">
              <p className="text-sm font-medium">尚未发布任何版本</p>
              <p className="mt-1 text-xs leading-5 text-ink-muted">
                按三步向导上传安装包、填写内容并发布，即可生成首个线上版本。
              </p>
            </div>
          )}
        </div>

        <div className="min-w-0 xl:border-l xl:border-hairline xl:pl-6">
          {sectionMode === "RELEASE" ? (
            <PublishWizard
              appId={appId}
              apiBase={apiBase}
              releases={releases}
              appIconUrl={appIconUrl}
              appUrl={appUrl}
              onDone={(message) => {
                toast.success(message);
                router.refresh();
              }}
            />
          ) : (
            <p className="rounded-[18px] border border-dashed border-hairline px-4 py-6 text-center text-sm text-ink-muted">
              网页作品无需上传安装包，更新方式为直接修改访问链接。
            </p>
          )}
        </div>
      </div>

      {drafts.length > 0 ? (
        <section className="rounded-[18px] border border-[#f0d9a8] bg-[#fff9ec] p-4">
          <h3 className="text-sm font-semibold text-[#8a6100]">
            待发布草稿（{drafts.length}）
          </h3>
          <p className="mt-1 text-xs text-[#8a6100]/90">
            草稿不会出现在前台，点击「立即发布」后才会设为当前版本并对外提供下载；超过 24
            小时未发布的草稿会连同服务器上的安装包自动删除，需要重新上传。
          </p>
          <ul className="mt-3 space-y-2">
            {drafts.map((draft) => (
              <li
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-white px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    v{draft.versionName}
                    <span className="ml-1.5 text-xs font-normal text-ink-muted">（{draft.versionCode}）</span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {formatBytes(draft.fileSize)} · 创建于 {formatDateTime(draft.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runAction(draft.id, "publish")}
                  disabled={acting !== null}
                  className="btn-primary btn-xs"
                >
                  {acting === `${draft.id}:publish` ? "发布中…" : "立即发布"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">版本历史（{releases.length}）</h3>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-ink-muted">发布新版本会自动取消旧版本的当前标记</p>
            {releases.length > KEEP_LATEST ? (
              <button
                type="button"
                onClick={() => void handlePrune()}
                disabled={pruning || acting !== null}
                className="btn-danger-solid btn-xs"
              >
                {pruning ? "清理中…" : `清理旧版本（保留 ${KEEP_LATEST} 个）`}
              </button>
            ) : null}
          </div>
        </div>
        {releases.length === 0 ? (
          <p className="rounded-[18px] border border-dashed border-hairline px-4 py-8 text-center text-sm text-ink-muted">
            暂无版本
          </p>
        ) : (
          /* 直接铺在外层 surface 卡片里：table-shell 会再套一层圆角描边，形成双重卡片 */
          <ul className="divide-y divide-hairline px-4">
            {releases.map((release) => (
              <li key={release.id} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">v{release.versionName}</span>
                    <span className="text-xs text-ink-muted">（{release.versionCode}）</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[release.status]}`}>
                      {STATUS_LABEL[release.status]}
                    </span>
                    {release.isCurrent ? (
                      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
                        当前版本
                      </span>
                    ) : null}
                    {versionUsage[String(release.versionCode)]?.suggestRetire ? (
                      <span className="rounded-full bg-[#fdf2f1] px-2 py-0.5 text-[11px] font-medium text-[#c0392b]">
                        建议淘汰
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {formatBytes(release.fileSize)} ·{" "}
                    {release.publishedAt
                      ? `发布于 ${formatDateTime(release.publishedAt)}`
                      : `创建于 ${formatDateTime(release.createdAt)}`}
                    {" · "}
                    近 30 天活跃{" "}
                    <span className="tabular-nums text-ink">
                      {versionUsage[String(release.versionCode)]?.devices ?? 0}
                    </span>{" "}
                    台
                    {versionUsage[String(release.versionCode)]?.devices
                      ? `（占比 ${versionUsage[String(release.versionCode)].share}%）`
                      : ""}
                  </p>
                  {release.changelog ? (
                    <div className="mt-1">
                      <CollapsibleChangelog
                        text={release.changelog}
                        lines={2}
                        className="text-xs leading-5 text-ink-muted"
                        toggleClassName="mt-0.5 text-[11px] font-medium text-brand hover:underline"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {showDownload && release.status !== "DRAFT" ? (
                    <DownloadButton releaseId={release.id} label="下载" variant="ghost" />
                  ) : null}

                  {release.status === "DRAFT" ? (
                    <button
                      type="button"
                      onClick={() => void runAction(release.id, "publish")}
                      disabled={acting !== null}
                      className="btn-primary btn-xs"
                    >
                      {acting === `${release.id}:publish` ? "发布中…" : "发布"}
                    </button>
                  ) : null}

                  {release.status === "PUBLISHED" && !release.isCurrent ? (
                    <button
                      type="button"
                      onClick={() => void runAction(release.id, "set-current")}
                      disabled={acting !== null}
                      className="btn-quiet btn-xs"
                    >
                      {acting === `${release.id}:set-current` ? "切换中…" : "设为当前"}
                    </button>
                  ) : null}

                  {release.status !== "ARCHIVED" && !release.isCurrent ? (
                    <button
                      type="button"
                      onClick={() => void runAction(release.id, "archive")}
                      disabled={acting !== null}
                      className="btn-quiet btn-xs"
                    >
                      {acting === `${release.id}:archive` ? "归档中…" : "归档"}
                    </button>
                  ) : null}

                  {!release.isCurrent ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete(release.id, release.versionName)}
                      disabled={acting !== null}
                      className="btn-danger btn-xs"
                    >
                      {acting === `${release.id}:delete` ? "删除中…" : "删除"}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
