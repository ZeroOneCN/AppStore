import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppIcon } from "@/components/app-card";
import { AppForm } from "@/components/admin/app-form";
import { DeleteAppButton } from "@/components/admin/delete-app-button";
import { IconUploader } from "@/components/admin/icon-uploader";
import { ReleaseManager } from "@/components/admin/release-manager";
import { ScreenshotManager } from "@/components/admin/screenshot-manager";
import type { AdminAppData, AdminReleaseData } from "@/components/admin/types";
import { formatDateTime } from "@/lib/format";
import { isAppError } from "@/server/infra/errors";
import { getAppById, listAdminFacets, parseJsonArray } from "@/server/services/app.service";
import { cleanupExpiredDrafts, listAllReleases } from "@/server/services/release.service";
import { getAppVersionUsage } from "@/server/services/device-version.service";
import { listDevelopers } from "@/server/services/developer.service";
import { listSections } from "@/server/services/section.service";
import { requireAdminPage } from "@/server/http/guards";

/** 动态路由参数 */
type RouteParams = Promise<{ id: string }>;

/** 查询参数：created=1 表示刚由新建页一步创建完成；tab 控制管理分区 */
type RouteSearchParams = Promise<{ created?: string; version?: string; tab?: string }>;

/** 合法的管理分区 */
type DetailTab = "versions" | "info" | "assets";

/** 分区标签配置 */
const TABS: Array<{ key: DetailTab; label: string }> = [
  { key: "versions", label: "版本发布" },
  { key: "info", label: "基础信息" },
  { key: "assets", label: "图标与截图" },
];

/**
 * 解析查询参数中的管理分区，非法值回退到版本发布。
 * @param value 原始 tab 参数
 * @returns 命中的分区
 */
function parseTab(value: string | undefined): DetailTab {
  return value === "info" || value === "assets" ? value : "versions";
}

/**
 * 应用详情数据区：按分区渲染版本发布、基础信息与图标截图。
 * @param props.params 路由参数
 * @param props.searchParams 查询参数，用于展示创建成功提示与当前分区
 * @returns 管理界面
 */
async function AdminAppContent({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: RouteSearchParams;
}) {
  await connection();
  await requireAdminPage();
  const { id } = await params;
  const { created, version, tab } = await searchParams;
  const activeTab = parseTab(tab);

  let record;
  try {
    record = await getAppById(id);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  // 打开应用详情时顺带清理超时未发布的草稿，避免遗留安装包长期占用磁盘
  await cleanupExpiredDrafts();

  const [releases, facets, developers, sections, versionUsage] = await Promise.all([
    listAllReleases(id),
    listAdminFacets(),
    listDevelopers(),
    listSections(),
    getAppVersionUsage(id),
  ]);

  const section = sections.find((item) => item.key === record.type);
  const app: AdminAppData = {
    id: record.id,
    slug: record.slug,
    name: record.name,
    summary: record.summary,
    description: record.description,
    type: record.type,
    sectionName: section?.name ?? record.type,
    sectionMode: section?.mode ?? "RELEASE",
    category: record.category,
    tags: parseJsonArray(record.tags),
    webUrl: record.webUrl,
    packageName: record.packageName,
    visibility: record.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC",
    pinned: record.pinned,
    developerId: record.developerId,
    iconUrl: record.iconPath ? `/api/assets/${record.iconPath}` : null,
    screenshots: parseJsonArray(record.screenshots).map((path) => `/api/assets/${path}`),
  };

  const releaseData: AdminReleaseData[] = releases.map((release) => ({
    id: release.id,
    versionName: release.versionName,
    versionCode: release.versionCode,
    changelog: release.changelog,
    fileSize: release.fileSize,
    sha256: release.sha256,
    minSdk: release.minSdk,
    forceUpdate: release.forceUpdate,
    minSupportedVersionCode: release.minSupportedVersionCode,
    status:
      release.status === "PUBLISHED" || release.status === "ARCHIVED" ? release.status : "DRAFT",
    isCurrent: release.isCurrent,
    publishedAt: release.publishedAt?.toISOString() ?? null,
    createdAt: release.createdAt.toISOString(),
  }));

  const currentRelease = releaseData.find((release) => release.isCurrent) ?? null;

  /**
   * 生成分区链接：版本发布保持干净地址，其余带 tab 参数。
   * @param target 目标分区
   * @returns 分区链接
   */
  function tabHref(target: DetailTab): string {
    return target === "versions" ? `/admin/apps/${app.id}` : `/admin/apps/${app.id}?tab=${target}`;
  }

  return (
    <div className="w-full space-y-6">
      <div>
        <Link
          href="/admin/apps"
          className="inline-flex items-center gap-1 text-sm text-ink-muted transition hover:text-brand"
        >
          ← 返回应用列表
        </Link>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <AppIcon name={app.name} iconUrl={app.iconUrl} size={56} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="page-title truncate">{app.name}</h1>
                {app.pinned ? (
                  <span className="rounded-full bg-[#fff9ec] px-2 py-0.5 text-[11px] text-[#8a6100]">
                    置顶
                  </span>
                ) : null}
                {app.visibility === "PRIVATE" ? (
                  <span className="rounded-full bg-[#fdf2f1] px-2 py-0.5 text-[11px] text-[#c0392b]">
                    私有
                  </span>
                ) : null}
                {currentRelease ? (
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
                    线上 v{currentRelease.versionName}
                  </span>
                ) : (
                  <span className="rounded-full bg-parchment px-2 py-0.5 text-[11px] text-ink-muted">
                    未发布
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">/apps/{app.slug}</p>
            </div>
          </div>

          <Link
            href={`/apps/${app.slug}`}
            target="_blank"
            rel="noreferrer"
            className="btn-quiet btn-sm"
          >
            {app.visibility === "PUBLIC" ? "查看前台页面" : "预览私有页面"}
          </Link>
        </div>
      </div>

      {created === "1" ? (
        <div
          role="status"
          className="rounded-[11px] bg-brand-soft px-4 py-3.5"
        >
          <p className="text-[13px] font-medium text-brand">
            应用已创建{version ? `，首个版本 v${version} 已发布` : ""}
          </p>
          <p className="mt-1 text-xs leading-5 text-brand/80">
            当前位于「版本发布」：可继续上传新版本；基础信息与图标截图请使用上方标签切换。
          </p>
        </div>
      ) : null}

      {/* 单层下划线标签，避免分段控件内再嵌一层高亮 */}
      <nav
        aria-label="应用管理分区"
        className="flex flex-wrap items-center gap-x-7 border-b border-hairline text-sm"
      >
        {TABS.map((item) => {
          const active = activeTab === item.key;
          return (
            <Link
              key={item.key}
              href={tabHref(item.key)}
              aria-current={active ? "page" : undefined}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 py-3 transition ${
                active
                  ? "border-brand font-medium text-brand"
                  : "border-transparent text-ink-muted hover:border-ink/15 hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {activeTab === "versions" ? (
        <section className="surface p-5">
          <ReleaseManager
            appId={app.id}
            sectionMode={app.sectionMode}
            releases={releaseData}
            versionUsage={versionUsage}
            appIconUrl={app.iconUrl}
            appUrl={`/apps/${app.slug}`}
          />
        </section>
      ) : null}

      {activeTab === "info" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="min-w-0">
            <AppForm
              mode="edit"
              app={app}
              sections={sections
                .filter(
                  (item) =>
                    item.key === record.type ||
                    (item.enabled && (item.artifact === "APK" || item.artifact === "NONE")),
                )
                .map((item) => ({ key: item.key, name: item.name, mode: item.mode }))}
              categories={facets.categories}
              tagOptions={facets.tags}
              developerOptions={developers.map((developer) => ({
                id: developer.id,
                username: developer.username,
                displayName: developer.displayName,
              }))}
            />
          </section>

          <aside className="space-y-6">
            <section className="surface p-5 text-xs text-ink-muted">
              <h2 className="mb-3 text-sm font-semibold text-ink">记录信息</h2>
              <dl className="space-y-2">
                <div className="flex justify-between gap-3">
                  <dt>应用 ID</dt>
                  <dd className="truncate font-mono text-[11px]">{app.id}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>创建时间</dt>
                  <dd>{formatDateTime(record.createdAt.toISOString())}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>最近更新</dt>
                  <dd>{formatDateTime(record.updatedAt.toISOString())}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>下载次数</dt>
                  <dd>{record.downloadCount}</dd>
                </div>
              </dl>
            </section>

            <section className="surface p-5">
              <h2 className="mb-2 text-sm font-semibold text-[#c0392b]">危险操作</h2>
              <p className="mb-3 text-xs text-ink-muted">
                删除后应用、版本记录与磁盘文件将一并清除。
              </p>
              <DeleteAppButton appId={app.id} appName={app.name} />
            </section>
          </aside>
        </div>
      ) : null}

      {activeTab === "assets" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="surface min-w-0 p-5">
            <h2 className="mb-3 text-sm font-semibold">截图管理</h2>
            <ScreenshotManager appId={app.id} screenshots={app.screenshots} />
          </section>

          <aside className="surface h-fit p-5">
            <h2 className="mb-3 text-sm font-semibold">应用图标</h2>
            <IconUploader appId={app.id} iconUrl={app.iconUrl} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 后台应用详情页。
 * @param props.params 路由参数
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminAppDetailPage({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: RouteSearchParams;
}) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-4 w-24 rounded bg-parchment" />
          <div className="h-14 w-64 rounded-xl bg-parchment" />
          <div className="h-72 rounded-[18px] bg-parchment" />
        </div>
      }
    >
      <AdminAppContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
