"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkApkFile } from "@/lib/apk-file";
import { uploadApkInChunks } from "@/lib/chunked-upload";
import { formatBytes } from "@/lib/format";
import { FilePicker } from "@/components/ui/file-picker";
import { HelpTip } from "./help-tip";
import type { AdminReleaseData } from "./types";
import { errorMessageOf, inputClass, labelClass } from "./ui";

/** 步骤一返回的解析结果 */
interface StagedParsed {
  packageName: string;
  versionCode: number;
  versionName: string;
  minSdk: number | null;
  fileSize: number;
  sha256: string;
}

/** 图标候选 */
interface StagedIcon {
  id: string;
  label: string;
  dataUrl: string;
}

/** 暂存上传响应 */
interface StageResponse {
  token: string;
  parsed: StagedParsed;
  icons: StagedIcon[];
}

/** 向导步骤 */
type WizardStep = 1 | 2 | 3;

/** 步骤标题 */
const STEP_LABELS: Array<{ step: WizardStep; title: string; hint: string }> = [
  { step: 1, title: "上传安装包", hint: "选择 APK 并解析版本信息" },
  { step: 2, title: "填写内容", hint: "更新日志与应用图标" },
  { step: 3, title: "发布上线", hint: "确认信息并发布" },
];

/**
 * 三步发布向导：上传解析 → 填写内容与图标 → 确认发布。
 * 第一步把 APK 暂存在服务端，第三步直接提交，无需重复上传大文件。
 * @param props.appId 应用 ID
 * @param props.apiBase 接口前缀
 * @param props.releases 现有版本，用于提示同版本号覆盖
 * @param props.appIconUrl 当前应用图标，用于“保留原图标”选项
 * @param props.appUrl 应用前台页面地址，发布成功后可跳转查看
 * @param props.onDone 发布完成后的回调，参数为提示文案
 * @returns 向导界面
 */
export function PublishWizard({
  appId,
  apiBase = "/api/admin",
  releases,
  appIconUrl,
  appUrl,
  onDone,
}: {
  appId: string;
  apiBase?: string;
  releases: AdminReleaseData[];
  appIconUrl?: string | null;
  appUrl?: string | null;
  onDone: (message: string) => void;
}) {
  const [step, setStep] = useState<WizardStep>(1);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [staged, setStaged] = useState<StageResponse | null>(null);
  const [iconId, setIconId] = useState<string>("");
  const [changelog, setChangelog] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [submitting, setSubmitting] = useState<"publish" | "draft" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 发布成功后的结果，用于展示完成提示与跳转入口 */
  const [success, setSuccess] = useState<{
    versionName: string;
    versionCode: number;
    publish: boolean;
  } | null>(null);

  const conflict =
    staged !== null && releases.some((release) => release.versionCode === staged.parsed.versionCode);

  /** 步骤内容容器：切换步骤后按需补滚动，避免上传完成后还要手动下滑选图标 */
  const bodyRef = useRef<HTMLDivElement | null>(null);
  /** 发布完成面板：成功后拉回视野，避免停留在页面底部的空白区 */
  const successRef = useRef<HTMLDivElement | null>(null);
  /** 图标单行轨道：横向滚动，两端按是否还有内容显示遮罩与箭头 */
  const iconTrackRef = useRef<HTMLDivElement | null>(null);
  const [iconEdge, setIconEdge] = useState({ left: false, right: false });

  /**
   * 重新判断图标轨道两端是否还有未展示的图标。
   * @returns 无
   */
  const measureIcons = useCallback(() => {
    const track = iconTrackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setIconEdge({
      left: track.scrollLeft > 2,
      right: maxScroll - track.scrollLeft > 2,
    });
  }, []);

  /**
   * 图标轨道向左或向右翻一屏（到头即停，不循环）。
   * @param direction -1 向左，1 向右
   * @returns 无
   */
  function scrollIcons(direction: -1 | 1): void {
    const track = iconTrackRef.current;
    if (!track) return;
    track.scrollTo({
      left: track.scrollLeft + Math.round(track.clientWidth * 0.8) * direction,
      behavior: "smooth",
    });
  }

  // 图标轨道在第二步才挂载，进入该步或图标数量变化时重新测量两端状态
  useEffect(() => {
    if (step !== 2) return;
    measureIcons();
    const track = iconTrackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureIcons);
    observer.observe(track);
    return () => observer.disconnect();
  }, [measureIcons, step, staged?.icons.length, appIconUrl]);

  useEffect(() => {
    if (success) {
      successRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const node = bodyRef.current;
    if (!node) return;
    // 只补足超出视口底部的距离，且不把内容顶部推到页面顶栏以下
    const rect = node.getBoundingClientRect();
    const overflow = rect.bottom - (window.innerHeight - 24);
    if (overflow <= 0) return;
    window.scrollBy({ top: Math.min(overflow, Math.max(rect.top - 88, 0)), behavior: "smooth" });
  }, [step, success]);

  /**
   * 重置向导到第一步。
   * @returns 无
   */
  function reset(): void {
    setStep(1);
    setFile(null);
    setFileInputKey((key) => key + 1);
    setProgress(0);
    setStaged(null);
    setIconId("");
    setChangelog("");
    setOverwrite(false);
    setError(null);
    setSubmitting(null);
    setSuccess(null);
  }

  /**
   * 第一步：以二进制流上传并解析，成功后进入第二步。
   * @returns 无
   */
  async function handleStage(): Promise<void> {
    if (!file) {
      setError("请先选择 APK 文件");
      return;
    }
    const invalid = await checkApkFile(file);
    if (invalid) {
      setError(invalid);
      setFile(null);
      setFileInputKey((key) => key + 1);
      return;
    }

    setUploading(true);
    setProgress(0);
    setError(null);

    try {
      // 5 MB 分片 + 断点续传：弱网断开后再次点击只补传缺失分片
      const payload = await uploadApkInChunks<StageResponse>(file, {
        onProgress: (next) => setProgress(next.percent),
      });
      setStaged(payload);
      setIconId(payload.icons[0]?.id ?? "");
      const duplicated = releases.some(
        (release) => release.versionCode === payload.parsed.versionCode,
      );
      setOverwrite(duplicated);
      setProgress(100);
      setStep(2);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : `解析失败（HTTP 未知），请检查安装包后重试`,
      );
    } finally {
      setUploading(false);
    }
  }

  /**
   * 第三步：提交暂存安装包，按选择发布或保存草稿。
   * @param publish 是否立即发布为当前版本
   * @returns 无
   */
  async function handleCommit(publish: boolean): Promise<void> {
    if (!staged) return;
    setSubmitting(publish ? "publish" : "draft");
    setError(null);

    try {
      const response = await fetch(`${apiBase}/apps/${appId}/releases/staged`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: staged.token,
          changelog,
          iconId,
          overwrite,
          publish,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessageOf(data, publish ? "发布失败，请稍后重试" : "保存草稿失败，请稍后重试"));
        return;
      }

      const versionName = staged.parsed.versionName;
      const versionCode = staged.parsed.versionCode;
      const label = `v${versionName}（${versionCode}）`;
      onDone(
        publish
          ? `已发布 ${label} 为当前版本`
          : `已保存 ${label} 为草稿，可在「待发布草稿」中发布`,
      );
      // 保留完成页而不是直接重置，避免用户误以为没有提交
      setSuccess({ versionName, versionCode, publish });
      setChangelog("");
      setStaged(null);
      setIconId("");
    } catch {
      setError("网络异常，请检查连接后重试");
    } finally {
      setSubmitting(null);
    }
  }

  // 提交成功后展示完成页：明确告知结果，并提供查看前台页面与继续发布的入口
  if (success) {
    return (
      <div
        ref={successRef}
        role="status"
        className="rounded-[14px] border border-hairline p-4"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-base font-semibold text-white">
            ✓
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-ink">
              {success.publish ? "发布成功" : "草稿已保存"}
            </p>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              {success.publish
                ? `v${success.versionName}（${success.versionCode}）已设为当前版本，前台下载与更新检查已同步。`
                : `v${success.versionName}（${success.versionCode}）已保存为草稿，可在「待发布草稿」中点击“立即发布”。`}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {appUrl ? (
            <Link href={appUrl} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
              {success.publish ? "查看已发布的应用页面" : "查看应用页面"}
            </Link>
          ) : null}
          <button type="button" onClick={reset} className="btn-secondary btn-sm">
            继续发布新版本
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">发布新版本</h3>
        <p className="text-xs text-ink-muted">
          上传 → 填写 → 发布，三步完成
        </p>
      </div>

      <ol className="mt-3 flex flex-wrap items-center gap-1.5">
        {STEP_LABELS.map((item) => {
          const active = step === item.step;
          const done = step > item.step;
          return (
            <li
              key={item.step}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition ${
                active
                  ? "border-brand bg-brand-soft text-brand"
                  : done
                    ? "border-hairline text-ink"
                    : "border-hairline text-ink-muted"
              }`}
            >
              <span
                className={`flex size-[18px] shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                  active || done ? "bg-brand text-white" : "bg-parchment text-ink-muted"
                }`}
              >
                {done ? "✓" : item.step}
              </span>
              <span className="whitespace-nowrap">{item.title}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-ink-muted">
        {STEP_LABELS.find((item) => item.step === step)?.hint}
      </p>

      <div ref={bodyRef} className="min-h-[240px]">
        {error ? (
          <p role="alert" className="mt-3 rounded-[11px] bg-[#fdf2f1] px-3 py-2 text-[13px] text-[#c0392b]">
            {error}
          </p>
        ) : null}

        {step === 1 ? (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="wizard-apk" className={labelClass}>
                APK 文件
                <HelpTip text="先上传并解析，确认版本信息后再填写内容，避免重复上传几十 MB 文件。" />
              </label>
              <FilePicker
                key={fileInputKey}
                id="wizard-apk"
                accept=".apk,application/vnd.android.package-archive"
                onSelect={setFile}
                hint="未选择 APK 文件"
              />
            </div>

            {uploading ? (
              <div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-parchment">
                  <div
                    className="h-full rounded-full bg-brand transition-all"
                    style={{ width: `${Math.max(progress, 4)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">
                  {progress >= 100 ? "上传完成，正在解析版本信息…" : `正在上传… ${progress}%`}
                </p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void handleStage()}
              disabled={uploading}
              className="btn-primary"
            >
              {uploading ? "上传并解析中…" : "上传并解析"}
            </button>
          </div>
        ) : null}

        {step === 2 && staged ? (
          <div className="mt-4 space-y-3">
            {/* 解析结果压成一行，避免进入第二步后页面突然拉高、还要再滚动才能选图标 */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[11px] bg-parchment/70 px-3 py-2 text-[12px] leading-5">
              <span className="font-medium">
                v{staged.parsed.versionName}（{staged.parsed.versionCode}）
              </span>
              <span aria-hidden className="text-hairline">
                ·
              </span>
              <span className="max-w-[240px] truncate font-mono text-[11px] text-ink-muted">
                {staged.parsed.packageName}
              </span>
              <span aria-hidden className="text-hairline">
                ·
              </span>
              <span className="text-ink-muted">{formatBytes(staged.parsed.fileSize)}</span>
              <span aria-hidden className="text-hairline">
                ·
              </span>
              <span className="text-ink-muted">最低 API {staged.parsed.minSdk ?? "未声明"}</span>
            </div>

            {conflict ? (
              <label className="flex items-start gap-2.5 rounded-[11px] border border-[#f0d9a8] bg-[#fff9ec] px-3 py-2">
                <span className="relative mt-0.5 grid size-4 shrink-0 place-items-center">
                  <input
                    type="checkbox"
                    checked={overwrite}
                    onChange={(event) => setOverwrite(event.target.checked)}
                    className="peer size-4 cursor-pointer appearance-none rounded-[5px] border border-hairline bg-white transition checked:border-brand checked:bg-brand"
                  />
                  <svg
                    viewBox="0 0 16 16"
                    className="pointer-events-none absolute size-3 text-white opacity-0 transition peer-checked:opacity-100"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="m3.5 8 3 3 6-6" />
                  </svg>
                </span>
                <span className="min-w-0 text-[13px] leading-5">
                  <span className="font-medium text-[#8a6100]">
                    版本号 {staged.parsed.versionCode} 已存在
                  </span>
                  <span className="ml-1 text-xs text-[#8a6100]/90">
                    勾选覆盖同版本号，保留发布时间与下载统计。
                  </span>
                </span>
              </label>
            ) : null}

            <div>
              <label htmlFor="wizard-changelog" className={labelClass}>
                更新日志
                <HelpTip text="展示在详情页与客户端更新弹窗，支持换行。" />
              </label>
              <textarea
                id="wizard-changelog"
                rows={3}
                maxLength={2000}
                value={changelog}
                onChange={(event) => setChangelog(event.target.value)}
                className={inputClass}
                placeholder="例如：修复导入崩溃，优化列表加载"
              />
            </div>

            <div>
              <p className={labelClass}>
                应用图标
                <HelpTip text="列出 APK 内全部图标，默认选中最高清的一张；发布后同步更新应用图标。" />
                <span className="ml-auto text-[11px] font-normal text-ink-muted">
                  {appIconUrl ? staged.icons.length + 1 : staged.icons.length} 个可选
                </span>
              </p>
              {/* 单行横向滚动：图标再多也不撑高页面，两端给遮罩与箭头提示还有内容 */}
              <div className="relative">
                <div
                  ref={iconTrackRef}
                  onScroll={measureIcons}
                  className="no-scrollbar flex scroll-smooth gap-2 overflow-x-auto pb-1"
                >
                  {appIconUrl ? (
                    <label
                      className={`flex w-[84px] shrink-0 cursor-pointer flex-col items-center gap-1 rounded-[12px] border p-1.5 text-center transition ${
                        iconId === ""
                          ? "border-brand bg-brand-soft"
                          : "border-hairline hover:bg-parchment"
                      }`}
                    >
                      <input
                        type="radio"
                        name="wizard-icon"
                        checked={iconId === ""}
                        onChange={() => setIconId("")}
                        className="sr-only"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={appIconUrl} alt="当前图标" className="size-12 rounded-[10px] object-cover" />
                      <span className="w-full truncate text-[10px] text-ink-muted">保留当前图标</span>
                    </label>
                  ) : null}
                  {staged.icons.map((icon) => (
                    <label
                      key={icon.id}
                      className={`flex w-[84px] shrink-0 cursor-pointer flex-col items-center gap-1 rounded-[12px] border p-1.5 text-center transition ${
                        iconId === icon.id
                          ? "border-brand bg-brand-soft"
                          : "border-hairline hover:bg-parchment"
                      }`}
                    >
                      <input
                        type="radio"
                        name="wizard-icon"
                        checked={iconId === icon.id}
                        onChange={() => setIconId(icon.id)}
                        className="sr-only"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={icon.dataUrl} alt={icon.label} className="size-12 rounded-[10px] object-cover" />
                      <span className="w-full truncate text-[10px] text-ink-muted">{icon.label}</span>
                    </label>
                  ))}
                </div>

                {iconEdge.left ? (
                  <>
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 left-0 w-9 bg-gradient-to-r from-white via-white/80 to-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => scrollIcons(-1)}
                      aria-label="向左查看更多图标"
                      title="向左"
                      className="absolute top-1/2 left-0.5 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/95 text-ink shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition hover:bg-white active:scale-95"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="size-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="m15 6-6 6 6 6" />
                      </svg>
                    </button>
                  </>
                ) : null}

                {iconEdge.right ? (
                  <>
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-white via-white/80 to-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => scrollIcons(1)}
                      aria-label="向右查看更多图标"
                      title="向右"
                      className="absolute top-1/2 right-0.5 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-hairline bg-white/95 text-ink shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition hover:bg-white active:scale-95"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="size-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </button>
                  </>
                ) : null}
              </div>
              {staged.icons.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  未在该 APK 中解析到图标，可发布后在「图标与截图」中手动上传。
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setStep(3)} className="btn-primary">
                下一步
              </button>
              <button type="button" onClick={reset} className="btn-secondary">
                重新上传
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 && staged ? (
          <div className="mt-4 space-y-3">
            <dl className="space-y-2 rounded-[14px] border border-hairline px-4 py-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">版本</dt>
                <dd className="font-medium">v{staged.parsed.versionName}（{staged.parsed.versionCode}）</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">文件</dt>
                <dd>{formatBytes(staged.parsed.fileSize)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">更新日志</dt>
                <dd className="min-w-0 truncate text-right">{changelog.trim() || "未填写"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">图标</dt>
                <dd>
                  {iconId === ""
                    ? "保留当前图标"
                    : staged.icons.find((icon) => icon.id === iconId)?.label ?? "默认最高清"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">同版本号</dt>
                <dd>{conflict ? (overwrite ? "覆盖" : "未勾选覆盖（将被拒绝）") : "无冲突"}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCommit(true)}
                disabled={submitting !== null || (conflict && !overwrite)}
                className="btn-primary"
              >
                {submitting === "publish" ? "发布中…" : "发布上线"}
              </button>
              <button
                type="button"
                onClick={() => void handleCommit(false)}
                disabled={submitting !== null || (conflict && !overwrite)}
                className="btn-secondary"
              >
                {submitting === "draft" ? "保存中…" : "保存为草稿"}
              </button>
              <button type="button" onClick={() => setStep(2)} className="btn-secondary">
                上一步
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
