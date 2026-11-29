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
import { listAllReleases } from "@/server/services/release.service";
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

  const [releases, facets, developers, sections] = await Promise.all([
    listAllReleases(id),
    listAdminFacets(),
    listDevelopers(),
    listSections(),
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
          className="inline-flex items-center gap-1 text-sm text-neutral-500 transition hover:text-brand dark:text-neutral-400"
        >
          ← 返回应用列表
        </Link>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <AppIcon name={app.name} iconUrl={app.iconUrl} size={56} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-semibold tracking-tight">{app.name}</h1>
                {app.pinned ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    置顶
                  </span>
                ) : null}
                {app.visibility === "PRIVATE" ? (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                    私有
                  </span>
                ) : null}
                {currentRelease ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    线上 v{currentRelease.versionName}
                  </span>
                ) : (
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                    未发布
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-neutral-400">/apps/{app.slug}</p>
            </div>
          </div>

          <Link
            href={`/apps/${app.slug}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm transition hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {app.visibility === "PUBLIC" ? "查看前台页面" : "预览私有页面"}
          </Link>
        </div>
      </div>

      {created === "1" ? (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10"
        >
          <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
            应用已创建{version ? `，首个版本 v${version} 已发布` : ""}
          </p>
          <p className="mt-1 text-xs leading-5 text-emerald-700 dark:text-emerald-400">
            当前位于「版本发布」：可继续上传新版本；基础信息与图标截图请使用上方标签切换。
          </p>
        </div>
      ) : null}

      {/* 单层下划线标签，避免分段控件内再嵌一层高亮 */}
      <nav
        aria-label="应用管理分区"
        className="flex flex-wrap items-center gap-x-7 border-b border-black/[0.08] text-sm dark:border-white/10"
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
                  : "border-transparent text-neutral-500 hover:border-black/15 hover:text-neutral-900 dark:text-neutral-400 dark:hover:border-white/25 dark:hover:text-neutral-100"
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
            <section className="surface p-5 text-xs text-neutral-500 dark:text-neutral-400">
              <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-50">记录信息</h2>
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

            <section className="rounded-2xl border border-rose-200 bg-white p-5 dark:border-rose-500/30 dark:bg-neutral-900">
              <h2 className="mb-2 text-sm font-semibold text-rose-600 dark:text-rose-300">危险操作</h2>
              <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">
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
          <div className="h-4 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-14 w-64 rounded-xl bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-72 rounded-2xl bg-neutral-200 dark:bg-neutral-800" />
        </div>
      }
    >
      <AdminAppContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
