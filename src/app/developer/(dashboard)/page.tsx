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
        eyebrow="工作台"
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

      <div className="console-metrics">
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
          tone={pendingCount > 0 ? "brand" : "default"}
        />
      </div>

      <div className="console-split mt-6">
        <section className="console-panel">
          <div className="console-panel__head">
            <h2>我的应用</h2>
            <div className="console-panel__right">
              <Link href="/developer/apps" className="btn-ghost btn-xs">
                全部应用
              </Link>
            </div>
          </div>

          {apps.length === 0 ? (
            <div className="flex flex-col items-start gap-3 px-5 py-10">
              <p className="text-[13px] text-ink-muted">还没有应用，先创建一个再上传安装包。</p>
              <Link href="/developer/apps/new" className="btn-secondary btn-sm">
                新建应用
              </Link>
            </div>
          ) : (
            <ul className="console-list">
              {apps.slice(0, 5).map((app) => (
                <li key={app.id}>
                  <div className="console-list__main">
                    <b>{app.name}</b>
                    <span>
                      {app.currentVersion
                        ? `当前 v${app.currentVersion.versionName}`
                        : "尚未发布版本"}{" "}
                      · 下载 {app.downloadCount.toLocaleString("zh-CN")}
                    </span>
                  </div>
                  <Link href={`/developer/apps/${app.id}`} className="btn-ghost btn-xs shrink-0">
                    管理
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="console-panel">
          <div className="console-panel__head">
            <h2>最近活动</h2>
            <div className="console-panel__right">
              <Link href="/developer/logs" className="btn-ghost btn-xs">
                操作日志
              </Link>
            </div>
          </div>

          {audit.items.length === 0 ? (
            <p className="px-5 py-12 text-center text-[13px] text-ink-muted">
              当前账号还没有操作记录。
            </p>
          ) : (
            <ul className="console-list">
              {audit.items.map((item) => (
                <li key={item.id}>
                  <time className="mt-0.5 w-10 shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                    {formatDateTime(item.createdAt).slice(-5)}
                  </time>
                  <span className="min-w-0 flex-1 text-[12.5px] leading-5 text-ink-muted">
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
        <section className="console-panel mt-5">
          <div className="console-panel__head">
            <h2>待处理</h2>
            <div className="console-panel__right">
              <span className="chip">{pendingCount} 项</span>
            </div>
          </div>
          <ul className="console-list">
            {drafts.map((app) => (
              <li key={app.id}>
                <span className="console-dot console-dot--coral" />
                <div className="console-list__main">
                  <b>{app.name} 仍是草稿</b>
                  <span>最近更新 {formatDateTime(app.updatedAt)}，超过 24 小时未发布</span>
                </div>
                <Link href={`/developer/apps/${app.id}`} className="btn-ghost btn-xs shrink-0">
                  去发布
                </Link>
              </li>
            ))}
            {retireRows.map((row) => (
              <li key={`${row.appId}-${row.versionCode}`}>
                <span className="console-dot console-dot--amber" />
                <div className="console-list__main">
                  <b>
                    {row.appName} {row.versionName} 建议淘汰
                  </b>
                  <span>
                    仍在用 {row.devices} 台设备 · 占比 {row.share}%
                  </span>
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
          <div className="console-metrics">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[104px] px-3 py-4">
                <div className="h-3 w-16 rounded bg-parchment" />
                <div className="mt-3 h-7 w-24 rounded bg-parchment" />
              </div>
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
