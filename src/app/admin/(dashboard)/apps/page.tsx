import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppIcon } from "@/components/app-card";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { listAdminApps } from "@/server/services/app.service";
import { listSections } from "@/server/services/section.service";
import { requireAdminPage } from "@/server/http/guards";

/** 每页展示的应用数量 */
const PAGE_SIZE = 12;

/** 后台列表查询参数 */
type AdminAppsSearchParams = Promise<{
  q?: string;
  type?: string;
  visibility?: string;
  status?: string;
  sort?: string;
  page?: string;
}>;

/**
 * 生成带查询参数的列表地址。
 * @param params 当前查询参数
 * @param overrides 需要覆盖的键值，值为空表示移除
 * @returns 列表地址
 */
function buildHref(
  params: Record<string, string>,
  overrides: Record<string, string | undefined>,
): string {
  const merged: Record<string, string> = { ...params };
  for (const [key, value] of Object.entries(overrides)) {
    if (value) merged[key] = value;
    else delete merged[key];
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return query ? `/admin/apps?${query}` : "/admin/apps";
}

/**
 * 后台应用列表数据区。
 * @param props.searchParams 关键词、类型、可见性、排序与页码
 * @returns 指标带、筛选工具栏与应用表格
 */
async function AppsContent({ searchParams }: { searchParams: AdminAppsSearchParams }) {
  await connection();
  await requireAdminPage();
  const raw = await searchParams;
  const [apps, sections] = await Promise.all([listAdminApps(), listSections()]);
  const sectionMap = new Map(sections.map((section) => [section.key, section]));

  const q = (raw.q ?? "").trim();
  const type = raw.type && sectionMap.has(raw.type) ? raw.type : "";
  const visibility = raw.visibility === "PUBLIC" || raw.visibility === "PRIVATE" ? raw.visibility : "";
  const status = raw.status === "draft" || raw.status === "published" ? raw.status : "";
  const sort = raw.sort === "name" || raw.sort === "downloads" ? raw.sort : "recent";
  const activeParams: Record<string, string> = {};
  if (q) activeParams.q = q;
  if (type) activeParams.type = type;
  if (visibility) activeParams.visibility = visibility;
  if (status) activeParams.status = status;
  if (sort !== "recent") activeParams.sort = sort;

  const keyword = q.toLowerCase();
  const filtered = apps.filter((app) => {
    if (type && app.type !== type) return false;
    if (visibility && app.visibility !== visibility) return false;
    // 草稿定义为尚未产生当前版本；已发布则至少有一个正式版本
    if (status === "draft" && app.currentVersion) return false;
    if (status === "published" && !app.currentVersion) return false;
    if (!keyword) return true;
    return (
      app.name.toLowerCase().includes(keyword) ||
      app.slug.toLowerCase().includes(keyword) ||
      app.summary.toLowerCase().includes(keyword) ||
      (app.packageName ?? "").toLowerCase().includes(keyword)
    );
  });

  /**
   * 应用最近活动时间：取「记录更新时间」与「当前版本发布时间」的较大值。
   * 上传、编辑资料、发布新版本都会让应用在列表里前移，而编辑推荐位不会。
   * @param app 应用卡片
   * @returns 毫秒时间戳
   */
  const activityTime = (app: (typeof filtered)[number]): number =>
    Math.max(
      new Date(app.updatedAt).getTime(),
      app.currentVersion ? new Date(app.currentVersion.publishedAt).getTime() : 0,
    );

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "zh-CN");
    if (sort === "downloads") return b.downloadCount - a.downloadCount;
    return activityTime(b) - activityTime(a);
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, Number(raw.page) || 1), totalPages);
  const pageItems = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const published = apps.filter((app) => app.currentVersion).length;
  const statItems: Array<{ label: string; value: number; hint: string }> = [
    { label: "应用总数", value: apps.length, hint: "包含草稿与私有应用" },
    { label: "已发布", value: published, hint: "至少有一个正式版本" },
    ...sections.slice(0, 2).map((section) => ({
      label: section.name,
      value: apps.filter((app) => app.type === section.key).length,
      hint: section.mode === "WEB" ? "跳转外部链接" : "通过安装包分发",
    })),
    {
      label: "私有应用",
      value: apps.filter((app) => app.visibility === "PRIVATE").length,
      hint: "仅管理员与归属开发者可见",
    },
  ].slice(0, 4);

  const filteredActive = Boolean(q || type || visibility || status);

  return (
    <>
      <PageHeader
        eyebrow="应用"
        title="应用管理"
        description="统一管理应用信息、版本发布与安装包；列表按最近活动排序，点击行进入详情"
        actions={
          <Link href="/admin/apps/new" className="btn-primary">
            新建应用
          </Link>
        }
      />

      <div className="console-metrics">
        {statItems.map((item) => (
          <StatCard key={item.label} label={item.label} value={item.value} hint={item.hint} />
        ))}
      </div>

      <section className="console-panel mt-6">
        <form method="get" className="console-toolbar" aria-label="应用筛选">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="搜索名称、标识、简介或包名"
            className="input-apple h-10 w-full min-w-0 sm:w-64"
            aria-label="关键词搜索"
          />
          <Select
            name="type"
            defaultValue={type}
            className="h-10 w-full min-w-0 sm:w-40"
            menuClassName="w-max min-w-full"
            ariaLabel="类型筛选"
            options={[
              { value: "", label: "全部类型" },
              ...sections.map((section) => ({ value: section.key, label: section.name })),
            ]}
          />
          <Select
            name="visibility"
            defaultValue={visibility}
            className="h-10 w-full min-w-0 sm:w-36"
            menuClassName="w-max min-w-full"
            ariaLabel="可见性筛选"
            options={[
              { value: "", label: "全部可见性" },
              { value: "PUBLIC", label: "公开" },
              { value: "PRIVATE", label: "私有" },
            ]}
          />
          <Select
            name="status"
            defaultValue={status}
            className="h-10 w-full min-w-0 sm:w-32"
            menuClassName="w-max min-w-full"
            ariaLabel="发布状态筛选"
            options={[
              { value: "", label: "全部状态" },
              { value: "published", label: "已发布" },
              { value: "draft", label: "草稿" },
            ]}
          />
          <Select
            name="sort"
            defaultValue={sort}
            className="h-10 w-full min-w-0 sm:w-36"
            menuClassName="w-max min-w-full"
            ariaLabel="排序方式"
            options={[
              { value: "recent", label: "最近更新" },
              { value: "name", label: "名称" },
              { value: "downloads", label: "下载次数" },
            ]}
          />
          <button type="submit" className="btn-secondary btn-sm h-10">
            筛选
          </button>
          <Link href="/admin/apps" className="btn-ghost btn-xs h-10">
            重置
          </Link>
          <span className="console-toolbar__count console-toolbar__spacer">
            共 {sorted.length} 个{filteredActive ? "（已筛选）" : ""}
          </span>
        </form>

        {apps.length === 0 ? (
          <EmptyState
            title="还没有应用"
            description="先创建应用，再上传 APK 或填写网页链接"
            action={
              <Link href="/admin/apps/new" className="btn-primary">
                新建应用
              </Link>
            }
          />
        ) : pageItems.length === 0 ? (
          <EmptyState
            title="没有匹配的应用"
            description="换个关键词，或清除筛选条件后重试"
            action={
              <Link href="/admin/apps" className="btn-secondary">
                清除筛选
              </Link>
            }
          />
        ) : (
          <>
            <div className="console-table-wrap">
              <table className="console-table">
                <thead>
                  <tr>
                    <th>应用</th>
                    <th>分区 · 分类</th>
                    <th>开发者</th>
                    <th>版本</th>
                    <th className="is-right">下载</th>
                    <th>最近更新</th>
                    <th>状态</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((app) => (
                    <tr key={app.id}>
                      <td>
                        <Link href={`/admin/apps/${app.id}`} className="console-app-cell">
                          <AppIcon name={app.name} iconUrl={app.iconUrl} size={32} />
                          <span className="min-w-0">
                            <b>{app.name}</b>
                            <span>/{app.slug}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="is-nowrap">
                        {sectionMap.get(app.type)?.name ?? app.type}
                        <span className="text-ink-muted"> · {app.category}</span>
                      </td>
                      <td className="is-nowrap">
                        {app.developer
                          ? app.developer.displayName || app.developer.username
                          : <span className="is-muted">未指派</span>}
                      </td>
                      <td className="is-nowrap">
                        {app.currentVersion ? (
                          `v${app.currentVersion.versionName}`
                        ) : (
                          <span className="status-pill status-pill--warn">草稿</span>
                        )}
                      </td>
                      <td className="is-right">
                        {app.downloadCount.toLocaleString("zh-CN")}
                      </td>
                      <td className="is-nowrap is-muted">
                        {formatDateTime(new Date(activityTime(app)).toISOString())}
                      </td>
                      <td className="is-nowrap">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {app.pinned ? (
                            <span className="status-pill status-pill--info status-pill--plain">
                              置顶
                            </span>
                          ) : null}
                          {app.visibility === "PRIVATE" ? (
                            <span className="status-pill status-pill--bad">私有</span>
                          ) : (
                            <span className="text-[12px] text-ink-muted">公开</span>
                          )}
                        </span>
                      </td>
                      <td className="is-nowrap">
                        <Link href={`/admin/apps/${app.id}`} className="btn-ghost btn-xs">
                          管理
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
            <div className="console-panel__foot flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] text-ink-muted">
                第 {currentPage} / {totalPages} 页
              </span>
              <div className="flex items-center gap-2">
                {currentPage > 1 ? (
                  <Link
                    href={buildHref(activeParams, { page: String(currentPage - 1) })}
                    className="btn-secondary btn-sm"
                  >
                    上一页
                  </Link>
                ) : (
                  <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">上一页</span>
                )}
                {currentPage < totalPages ? (
                  <Link
                    href={buildHref(activeParams, { page: String(currentPage + 1) })}
                    className="btn-secondary btn-sm"
                  >
                    下一页
                  </Link>
                ) : (
                  <span className="btn-secondary btn-sm cursor-not-allowed opacity-50">下一页</span>
                )}
              </div>
            </div>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}

/**
 * 后台应用列表页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminAppsPage({ searchParams }: { searchParams: AdminAppsSearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse">
          <div className="space-y-2">
            <div className="h-3 w-16 rounded bg-parchment" />
            <div className="h-8 w-40 rounded-[11px] bg-parchment" />
            <div className="h-4 w-64 max-w-full rounded bg-parchment" />
          </div>
          <div className="console-metrics mt-6">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[92px] px-3 py-4">
                <div className="h-3 w-16 rounded bg-parchment" />
                <div className="mt-3 h-7 w-24 rounded bg-parchment" />
              </div>
            ))}
          </div>
          <div className="mt-6 h-16 rounded-[12px] bg-parchment" />
          <div className="mt-6 h-80 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <AppsContent searchParams={searchParams} />
    </Suspense>
  );
}
