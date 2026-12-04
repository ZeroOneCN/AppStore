import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppIcon } from "@/components/app-card";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { formatDateTime } from "@/lib/format";
import { requireDeveloperPage } from "@/server/http/guards";
import { listDeveloperApps } from "@/server/services/developer.service";

/**
 * 开发者应用列表数据区。
 * @returns 我的应用指标与表格
 */
async function DeveloperAppsContent() {
  await connection();
  const session = await requireDeveloperPage();
  const apps = await listDeveloperApps(session.sub);

  const published = apps.filter((app) => app.currentVersion !== null).length;
  const downloads = apps.reduce((sum, app) => sum + app.downloadCount, 0);

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="应用"
        title="我的应用"
        description="管理自己的应用与版本，上传 APK 后自动发布为当前版本"
        actions={
          <Link href="/developer/apps/new" className="btn-primary">
            新建应用
          </Link>
        }
      />

      <div className="console-metrics console-metrics--3">
        <StatCard label="应用总数" value={apps.length} hint="包含草稿与私有应用" />
        <StatCard label="已发布" value={published} hint="至少有一个正式版本" />
        <StatCard
          label="累计下载"
          value={downloads.toLocaleString("zh-CN")}
          hint="按成功响应计数"
        />
      </div>

      {apps.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="还没有应用"
            description="创建应用并上传第一个 APK，即可开始分发"
            action={
              <Link href="/developer/apps/new" className="btn-primary">
                新建应用
              </Link>
            }
          />
        </div>
      ) : (
        <section className="console-panel mt-6">
          <div className="console-panel__head">
            <h2>应用列表</h2>
            <div className="console-panel__right">
              <span className="console-toolbar__count">共 {apps.length} 个</span>
            </div>
          </div>

          <div className="console-table-wrap">
            <table className="console-table">
              <thead>
                <tr>
                  <th>应用</th>
                  <th>分区 · 分类</th>
                  <th>版本</th>
                  <th className="is-right">下载</th>
                  <th>最近更新</th>
                  <th>状态</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <Link href={`/developer/apps/${app.id}`} className="console-app-cell">
                        <AppIcon name={app.name} iconUrl={app.iconUrl} size={32} />
                        <span className="min-w-0">
                          <b>
                            {app.name}
                            {app.accessRole && app.accessRole !== "OWNER" ? (
                              <span className="ml-2 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-normal text-amber-700">
                                {app.accessRole === "EDITOR" ? "协作" : "只读"}
                              </span>
                            ) : null}
                          </b>
                          <span>/{app.slug}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="is-nowrap">
                      {app.section.name}
                      <span className="text-ink-muted"> · {app.category}</span>
                    </td>
                    <td className="is-nowrap">
                      {app.currentVersion ? (
                        `v${app.currentVersion.versionName}`
                      ) : (
                        <span className="status-pill status-pill--warn">草稿</span>
                      )}
                    </td>
                    <td className="is-right">{app.downloadCount.toLocaleString("zh-CN")}</td>
                    <td className="is-nowrap is-muted">{formatDateTime(app.updatedAt)}</td>
                    <td className="is-nowrap">
                      {app.visibility === "PRIVATE" ? (
                        <span className="status-pill status-pill--bad">私有</span>
                      ) : app.currentVersion ? (
                        <span className="status-pill status-pill--ok">已发布</span>
                      ) : (
                        <span className="status-pill status-pill--warn">未发布</span>
                      )}
                    </td>
                    <td className="is-nowrap">
                      <Link href={`/developer/apps/${app.id}`} className="btn-ghost btn-xs">
                        管理
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * 开发者应用列表页。
 * @returns 页面内容
 */
export default function DeveloperAppsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-8 w-40 rounded-[11px] bg-parchment" />
          <div className="console-metrics console-metrics--3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-20 px-3 py-4">
                <div className="h-3 w-16 rounded bg-parchment" />
                <div className="mt-3 h-7 w-20 rounded bg-parchment" />
              </div>
            ))}
          </div>
          <div className="h-64 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <DeveloperAppsContent />
    </Suspense>
  );
}
