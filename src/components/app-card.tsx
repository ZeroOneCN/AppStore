import Image from "next/image";
import Link from "next/link";
import type { AppCardDto } from "@/server/services/app.service";

/**
 * 应用图标，无图标时展示名称首字占位。
 * @param props.name 应用名称，用于占位与替代文本
 * @param props.iconUrl 图标地址
 * @param props.size 图标像素尺寸
 * @returns 图标元素
 */
export function AppIcon({
  name,
  iconUrl,
  size = 56,
}: {
  name: string;
  iconUrl: string | null;
  size?: number;
}) {
  const radius = Math.round(size * 0.24);

  if (iconUrl) {
    return (
      <Image
        src={iconUrl}
        alt={`${name} 图标`}
        width={size}
        height={size}
        unoptimized
        className="shrink-0 border border-hairline bg-white object-cover"
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }

  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center bg-brand font-semibold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), borderRadius: radius }}
    >
      {name.trim().charAt(0).toUpperCase() || "A"}
    </span>
  );
}

/**
 * 将版本发布时间格式化为月/日。
 * @param value ISO 时间字符串
 * @returns 形如 11/27 的短日期
 */
function formatShortDate(value: string): string {
  const date = new Date(value);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 应用卡片：Apple 商店网格卡（18px 圆角、发丝线、无投影）。
 * @param props.app 应用卡片数据
 * @param props.showUpdatedAt 是否展示应用更新时间，首页用于说明排序依据
 * @returns 卡片链接
 */
export function AppCard({ app, showUpdatedAt = false }: { app: AppCardDto; showUpdatedAt?: boolean }) {
  return (
    <Link
      href={`/apps/${app.slug}`}
      className="group flex h-full flex-col gap-3 rounded-[12px] border border-hairline bg-[var(--claude-canvas)] p-5 transition duration-300 hover:border-brand/50"
    >
      <div className="flex items-start gap-3.5">
        <AppIcon name={app.name} iconUrl={app.iconUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{app.name}</h3>
            {app.pinned ? (
              <span className="shrink-0 rounded-full bg-parchment px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                置顶
              </span>
            ) : null}
          </div>
          {/* 作者信息：头像 + 名称，官方应用使用盾牌标识，保持一行占位以对齐卡片 */}
          <div className="mt-1 flex min-h-[18px] items-center gap-1.5 text-[11px]">
            {app.developer ? (
              <>
                <span
                  aria-hidden
                  className="grid size-4 shrink-0 place-items-center rounded-full bg-parchment text-[9px] font-semibold text-ink-muted"
                >
                  {(app.developer.displayName || app.developer.username).trim().charAt(0).toUpperCase()}
                </span>
                <span className="truncate text-ink-muted">
                  {app.developer.displayName || app.developer.username}
                </span>
              </>
            ) : (
              <>
                <svg
                  viewBox="0 0 24 24"
                  className="size-3.5 shrink-0 text-brand"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6l-8-3Z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span className="truncate text-brand">平台官方</span>
              </>
            )}
          </div>
          {/* 固定预留两行简介高度，保证不同卡片下方的标签与底栏对齐 */}
          <p className="mt-1.5 line-clamp-2 min-h-[38px] text-[12px] leading-[19px] text-ink-muted">
            {app.summary}
          </p>
        </div>
      </div>

      {/* 标签固定单行：超出部分聚合为 +N，避免换行导致同排卡片错位 */}
      <div className="flex items-center gap-1.5 overflow-hidden">
        {[app.section.name, app.category, ...app.tags].slice(0, 3).map((label, index) => (
          <span
            key={`${label}-${index}`}
            className={`max-w-[96px] shrink-0 truncate rounded-full px-2.5 py-1 text-[11px] leading-none ${
              index === 0
                ? "bg-parchment text-ink"
                : index === 1
                  ? "text-ink-muted"
                  : "border border-hairline text-ink-muted"
            }`}
          >
            {label}
          </span>
        ))}
        {app.tags.length > 1 ? (
          <span className="shrink-0 rounded-full px-1.5 py-1 text-[11px] leading-none text-ink-muted">
            +{app.tags.length - 1}
          </span>
        ) : null}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline pt-3 text-[11px] text-ink-muted">
        <span className="truncate tabular-nums">
          {app.currentVersion
            ? `v${app.currentVersion.versionName}${
                showUpdatedAt ? ` · ${formatShortDate(app.updatedAt)} 更新` : ""
              }`
            : app.section.mode === "WEB"
              ? app.section.name
              : "尚未发布"}
        </span>
        <span className="shrink-0">{app.downloadCount} 次下载</span>
      </div>
    </Link>
  );
}
