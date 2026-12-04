import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { formatBytes, formatDateTime } from "@/lib/format";
import { greetingFor } from "@/lib/greeting";
import { changePercent, hoursSince } from "@/lib/time";
import { requireAdminPage } from "@/server/http/guards";
import { getAnalyticsOverview } from "@/server/services/analytics.service";
import { getAdminStats, listAdminApps } from "@/server/services/app.service";
import { AUDIT_ACTION_LABEL, listAuditLogs } from "@/server/services/audit.service";
import { getVersionInsights } from "@/server/services/device-version.service";
import { countInviteCodes } from "@/server/services/invite-code.service";
import { getServerDiagnostics } from "@/server/services/system-info.service";

/** 待处理事项的视觉类型 */
type TodoTone = "coral" | "amber" | "teal";

/** 待处理事项 */
interface TodoItem {
  key: string;
  tone: TodoTone;
  title: string;
  hint: string;
  action: string;
  href: string;
}

/** 待处理小圆点颜色 */
const TODO_DOT: Record<TodoTone, string> = {
  coral: "bg-[var(--claude-coral)]",
  amber: "bg-[var(--claude-amber)]",
  teal: "bg-[var(--claude-teal)]",
};

/**
 * 管理概览数据区：指标、待处理、最近活动与近 7 天下载。
 * 所有数字均来自现有 service，不新增接口。
 * @returns 概览页面
 */
async function OverviewContent() {
  await connection();
  const session = await requireAdminPage();

  const [stats, week, fortnight, month, diagnostics, apps, audit, invites, versions] =
    await Promise.all([
      getAdminStats(),
      getAnalyticsOverview({ days: 7 }),
      getAnalyticsOverview({ days: 14 }),
      getAnalyticsOverview({ days: 30 }),
      getServerDiagnostics(),
      listAdminApps(),
      listAuditLogs({ pageSize: 4 }),
      countInviteCodes(),
      getVersionInsights({ days: 30, rowLimit: 0 }),
    ]);

  const todayDownloads = week.series.at(-1)?.downloads ?? 0;
  const weekDownloads = week.series.reduce((sum, point) => sum + point.downloads, 0);
  const previousWeekDownloads = fortnight.series
    .slice(0, 7)
    .reduce((sum, point) => sum + point.downloads, 0);
  const weekChange = changePercent(weekDownloads, previousWeekDownloads);

  const drafts = apps.filter((app) => !app.currentVersion && hoursSince(app.updatedAt) >= 24);
  const retireRows = versions.rows.filter((row) => row.suggestRetire);

  const todos: TodoItem[] = [];
  if (drafts.length > 0) {
    todos.push({
      key: "drafts",
      tone: "coral",
      title: `${drafts.length} 个草稿超过 24 小时未发布`,
      hint: `最近一个：${drafts[0].name} · ${formatDateTime(drafts[0].updatedAt)}`,
      action: "去发布",
      href: "/admin/apps",
    });
  }
  if (retireRows.length > 0) {
    const top = retireRows[0];
    todos.push({
      key: "retire",
      tone: "amber",
      title: `${retireRows.length} 个旧版本建议淘汰`,
      hint: `${top.appName} ${top.versionName} · 占比 ${top.share}%`,
      action: "查看",
      href: "/admin/data?tab=installs",
    });
  }
  if (invites.available > 0) {
    todos.push({
      key: "invites",
      tone: "teal",
      title: `注册邀请码可用 ${invites.available} 个`,
      hint: `累计生成 ${invites.total} 个`,
      action: "管理",
      href: "/admin/accounts?tab=registration",
    });
  }

  const summaryParts: string[] = [];
  if (drafts.length > 0) summaryParts.push(`${drafts.length} 个草稿待发布`);
  if (retireRows.length > 0) summaryParts.push(`${retireRows.length} 条版本淘汰建议`);
  summaryParts.push(
    weekChange === null
      ? "近 7 天下载数据不足"
      : `近 7 天下载比上周${weekChange >= 0 ? "高" : "低"} ${Math.abs(weekChange).toFixed(0)}%`,
  );

  const maxDownloads = Math.max(...week.series.map((point) => point.downloads), 1);
  const peak =
    week.series.reduce<{ label: string; downloads: number } | null>(
      (best, point) => (!best || point.downloads > best.downloads ? point : best),
      null,
    ) ?? { label: "—", downloads: 0 };

  return (
    <div className="w-full">
      <PageHeader
        title={`${greetingFor()}，${session.username}`}
        description={summaryParts.join(" · ")}
        actions={
          <>
            <button type="button" className="btn-secondary" disabled title="周报导出将在后续版本提供">
              导出周报
            </button>
            <Link href="/admin/apps/new" className="btn-primary">
              新建应用
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="应用总数"
          value={stats.appTotal}
          hint={`已发布 ${stats.publishedCount} · 版本 ${stats.releaseTotal}`}
        />
        <StatCard
          label="今日下载"
          value={todayDownloads.toLocaleString("zh-CN")}
          hint={`近 7 天 ${weekDownloads.toLocaleString("zh-CN")} 次`}
        />
        <StatCard
          label="近 30 天活跃设备"
          value={month.totals.uniqueDevices.toLocaleString("zh-CN")}
          hint="按设备标识去重"
        />
        <StatCard
          label="存储占用"
          value={formatBytes(diagnostics.storageTotalBytes)}
          hint={
            diagnostics.disk ? `磁盘 ${diagnostics.disk.usagePercent}%` : "磁盘占用不可读"
          }
        />
      </div>

      <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-[1.35fr_0.85fr]">
        <section className="surface flex flex-col p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">待处理</h2>
            <span className="chip">{todos.length} 项</span>
          </div>

          {todos.length === 0 ? (
            <p className="mt-6 flex-1 text-sm text-ink-muted">当前没有需要处理的事项。</p>
          ) : (
            <ul className="mt-4 flex-1 divide-y divide-hairline">
              {todos.map((item) => (
                <li key={item.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className={`size-2 shrink-0 rounded-full ${TODO_DOT[item.tone]}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 truncate text-[12px] text-ink-muted">{item.hint}</p>
                  </div>
                  <Link href={item.href} className="btn-ghost btn-xs shrink-0">
                    {item.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface flex flex-col p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">最近活动</h2>
            <span className="chip">最新 4 条</span>
          </div>

          {audit.items.length === 0 ? (
            <p className="mt-6 flex-1 text-sm text-ink-muted">还没有操作记录。</p>
          ) : (
            <ul className="mt-4 flex-1 space-y-3">
              {audit.items.map((item) => (
                <li key={item.id} className="flex gap-3 text-[12px] leading-5">
                  <time className="shrink-0 font-mono text-ink-muted tabular-nums">
                    {formatDateTime(item.createdAt).slice(-5)}
                  </time>
                  <span className="min-w-0 text-ink-muted">
                    <b className="font-medium text-ink">{item.actor}</b>{" "}
                    {AUDIT_ACTION_LABEL[item.action] ?? item.action}
                    {item.target ? ` · ${item.target}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-4 rounded-[12px] bg-[var(--claude-dark)] p-5 text-[var(--claude-on-dark)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">近 7 天下载</h2>
            <p className="mt-1 text-[12px] text-[var(--claude-on-dark-soft)]">
              峰值 {peak.label} · {peak.downloads.toLocaleString("zh-CN")} 次 · 今天{" "}
              {todayDownloads.toLocaleString("zh-CN")} 次
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-[8px] bg-[var(--claude-dark-elev)] p-1">
            {[7, 30, 90].map((days) => (
              <Link
                key={days}
                href={`/admin/data?tab=installs&days=${days}`}
                className={`rounded-[6px] px-3 py-1.5 text-[12px] leading-none transition ${
                  days === 7
                    ? "bg-[var(--claude-dark-soft)] text-[var(--claude-on-dark)]"
                    : "text-[var(--claude-on-dark-soft)] hover:text-[var(--claude-on-dark)]"
                }`}
              >
                {days} 天
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-6 flex h-40 items-end gap-2" aria-hidden>
          {week.series.map((point) => (
            <div key={point.date} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2">
              <div
                className="w-full rounded-t-[3px] bg-[var(--claude-coral)]/80"
                style={{
                  height: `${Math.max((point.downloads / maxDownloads) * 100, point.downloads > 0 ? 3 : 0)}%`,
                }}
                title={`${point.label} · ${point.downloads} 次下载`}
              />
              <span className="truncate text-center text-[10px] text-[var(--claude-on-dark-soft)]">
                {point.label.slice(-5)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/**
 * 管理概览页。
 * @returns 页面内容
 */
export default function AdminOverviewPage() {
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
          <div className="h-56 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}
