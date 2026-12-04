import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { formatDateTime } from "@/lib/format";
import { greetingFor } from "@/lib/greeting";
import { hoursSince } from "@/lib/time";
import { requireDeveloperPage } from "@/server/http/guards";
import { getAnalyticsOverview } from "@/server/services/analytics.service";
import { listAppsByDeveloper } from "@/server/services/app.service";
import { AUDIT_ACTION_LABEL, listAuditLogs } from "@/server/services/audit.service";
import { getVersionInsights } from "@/server/services/device-version.service";

/**
 * 开发者概览数据区：只统计当前开发者名下的应用与操作记录。
 * @returns 概览页面
 */
async function DeveloperOverviewContent() {
  await connection();
  const session = await requireDeveloperPage();

  const [apps, analytics, versions, audit] = await Promise.all([
    listAppsByDeveloper(session.sub),
    getAnalyticsOverview({ days: 30, developerId: session.sub }),
    getVersionInsights({ days: 30, developerId: session.sub, rowLimit: 0 }),
    listAuditLogs({ actor: `dev:${session.username}`, pageSize: 4 }),
  ]);

  const totalDownloads = apps.reduce((sum, app) => sum + app.downloadCount, 0);
  const drafts = apps.filter((app) => !app.currentVersion && hoursSince(app.updatedAt) >= 24);
  const retireRows = versions.rows.filter((row) => row.suggestRetire);
  const pendingCount = drafts.length + retireRows.length;

  return (
    <div className="w-full">
      <PageHeader
        title={`${greetingFor()}，${session.username}`}
        description={
          pendingCount > 0
            ? `${drafts.length} 个草稿待发布 · ${retireRows.length} 条版本淘汰建议`
            : "当前没有需要处理的草稿或旧版本。"
        }
        actions={
          <Link href="/developer/apps/new" className="btn-primary">
            新建应用
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="我的应用" value={apps.length} hint="包含草稿与私有应用" />
        <StatCard
          label="累计下载"
          value={totalDownloads.toLocaleString("zh-CN")}
          hint="按成功响应计数"
        />
        <StatCard
          label="近 30 天安装设备"
          value={analytics.totals.uniqueDevices.toLocaleString("zh-CN")}
          hint="按设备标识去重"
        />
        <StatCard
          label="待处理"
          value={pendingCount}
          hint={pendingCount > 0 ? "草稿与旧版本建议" : "暂无"}
        />
      </div>

      <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-[1.35fr_0.85fr]">
        <section className="surface flex flex-col p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">我的应用</h2>
            <Link href="/developer/apps" className="btn-ghost btn-xs">
              全部应用
            </Link>
          </div>

          {apps.length === 0 ? (
            <div className="mt-6 flex flex-1 flex-col items-start gap-3">
              <p className="text-sm text-ink-muted">还没有应用，先创建一个再上传安装包。</p>
              <Link href="/developer/apps/new" className="btn-secondary btn-sm">
                新建应用
              </Link>
            </div>
          ) : (
            <ul className="mt-4 flex-1 divide-y divide-hairline">
              {apps.slice(0, 5).map((app) => (
                <li key={app.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{app.name}</p>
                    <p className="mt-0.5 truncate text-[12px] text-ink-muted">
                      {app.currentVersion
                        ? `当前 v${app.currentVersion.versionName}`
                        : "尚未发布版本"}{" "}
                      · 下载 {app.downloadCount.toLocaleString("zh-CN")}
                    </p>
                  </div>
                  <Link href={`/developer/apps/${app.id}`} className="btn-ghost btn-xs shrink-0">
                    管理
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface flex flex-col p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">最近活动</h2>
            <Link href="/developer/logs" className="btn-ghost btn-xs">
              操作日志
            </Link>
          </div>

          {audit.items.length === 0 ? (
            <p className="mt-6 flex-1 text-sm text-ink-muted">当前账号还没有操作记录。</p>
          ) : (
            <ul className="mt-4 flex-1 space-y-3">
              {audit.items.map((item) => (
                <li key={item.id} className="flex gap-3 text-[12px] leading-5">
                  <time className="shrink-0 font-mono text-ink-muted tabular-nums">
                    {formatDateTime(item.createdAt).slice(-5)}
                  </time>
                  <span className="min-w-0 text-ink-muted">
                    {AUDIT_ACTION_LABEL[item.action] ?? item.action}
                    {item.target ? ` · ${item.target}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {pendingCount > 0 ? (
        <section className="surface mt-4 p-5">
          <h2 className="text-sm font-semibold">待处理</h2>
          <ul className="mt-3 divide-y divide-hairline">
            {drafts.map((app) => (
              <li key={app.id} className="flex items-center gap-3 py-3 first:pt-0">
                <span className="size-2 shrink-0 rounded-full bg-[var(--claude-coral)]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">{app.name} 仍是草稿</p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    最近更新 {formatDateTime(app.updatedAt)}，超过 24 小时未发布
                  </p>
                </div>
                <Link href={`/developer/apps/${app.id}`} className="btn-ghost btn-xs shrink-0">
                  去发布
                </Link>
              </li>
            ))}
            {retireRows.map((row) => (
              <li
                key={`${row.appId}-${row.versionCode}`}
                className="flex items-center gap-3 py-3 last:pb-0"
              >
                <span className="size-2 shrink-0 rounded-full bg-[var(--claude-amber)]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">
                    {row.appName} {row.versionName} 建议淘汰
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    仍在用 {row.devices} 台设备 · 占比 {row.share}%
                  </p>
                </div>
                <Link href={`/developer/apps/${row.appId}`} className="btn-ghost btn-xs shrink-0">
                  查看
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * 开发者概览页。
 * @returns 页面内容
 */
export default function DeveloperOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-56 rounded-[11px] bg-parchment" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[104px] rounded-[12px] bg-parchment" />
            ))}
          </div>
          <div className="h-64 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <DeveloperOverviewContent />
    </Suspense>
  );
}
