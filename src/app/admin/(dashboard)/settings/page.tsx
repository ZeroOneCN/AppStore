import { connection } from "next/server";
import { Suspense } from "react";
import { PasswordForm } from "@/components/admin/password-form";
import { RefreshButton } from "@/components/admin/refresh-button";
import { SiteSettingsForm } from "@/components/admin/site-settings-form";
import { PageHeader } from "@/components/page-header";
import { formatBytes, formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/http/guards";
import { getEnv } from "@/server/infra/env";
import { getSiteSettings } from "@/server/services/settings.service";
import { getServerDiagnostics } from "@/server/services/system-info.service";

/**
 * 将秒数格式化为「X 天 Y 小时」。
 * @param seconds 秒数
 * @returns 可读时长
 */
function formatDuration(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  return `${minutes} 分`;
}

/**
 * 设置页数据区：站点配置、账号安全与运行环境。
 * @returns 设置内容
 */
async function SettingsContent() {
  await connection();
  const session = await requireAdminPage("/admin/settings");
  const settings = await getSiteSettings();
  const env = getEnv();
  const diagnostics = await getServerDiagnostics();
  const disk = diagnostics.disk;

  return (
    <div className="w-full">
      <PageHeader title="系统设置" description="站点运行配置与管理员账号安全" />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SiteSettingsForm settings={settings} />
        <PasswordForm />
      </div>

      <section className="surface mt-5 p-6">
        <h2 className="text-sm font-semibold">运行环境</h2>
        <p className="mt-1 text-xs text-ink-muted">
          敏感配置仍由服务器环境变量管理，不会写入数据库或在前台展示明文
        </p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          {[
            { label: "当前管理员", value: session.username },
            { label: "数据库", value: env.DATABASE_URL.startsWith("file:") ? "SQLite（本地文件）" : "外部数据库" },
            { label: "文件存储目录", value: env.STORAGE_DIR },
            { label: "会话密钥", value: "已配置（隐藏）" },
            { label: "下载签名密钥", value: "已配置（隐藏）" },
            { label: "站点兜底地址", value: env.BASE_URL },
          ].map((item) => (
            <div key={item.label} className="panel-muted">
              <dt className="text-xs text-ink-muted">{item.label}</dt>
              <dd className="mt-1 break-all font-medium">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="surface mt-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">服务器状态</h2>
            <p className="mt-1 text-xs text-ink-muted">
              采样于 {formatDateTime(diagnostics.sampledAt)} · 仅展示容量与运行时信息，不包含密钥
            </p>
          </div>
          <RefreshButton label="刷新状态" />
        </div>

        {disk ? (
          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">磁盘使用</span>
              <span className="tabular-nums text-ink-muted">
                已用 {formatBytes(disk.used)} / 共 {formatBytes(disk.total)}（{disk.usagePercent}%）
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-parchment">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.max(2, disk.usagePercent))}%`,
                  backgroundColor:
                    disk.usagePercent >= 85
                      ? "var(--claude-red)"
                      : disk.usagePercent >= 70
                        ? "var(--claude-amber)"
                        : "var(--claude-coral)",
                }}
              />
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">
              可用 {formatBytes(disk.free)} · 存储目录 {diagnostics.storageRoot}
            </p>
          </div>
        ) : (
          <p className="mt-4 rounded-[14px] border border-dashed border-hairline px-4 py-3 text-xs text-ink-muted">
            当前运行环境无法读取磁盘容量，可能是不支持 statfs 的挂载方式。
          </p>
        )}

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {diagnostics.buckets.map((bucket) => (
            <div key={bucket.key} className="panel-muted">
              <p className="text-xs text-ink-muted">{bucket.label}</p>
              <p className="mt-1 text-sm font-medium tabular-nums">{formatBytes(bucket.bytes)}</p>
              <p className="mt-0.5 text-[11px] text-ink-muted">{bucket.files} 个文件</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          存储合计 {formatBytes(diagnostics.storageTotalBytes)}，清理旧版本后该数值会立即下降。
        </p>

        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              label: "进程内存",
              value: `${formatBytes(diagnostics.memory.rss)}（堆 ${formatBytes(diagnostics.memory.heapUsed)}）`,
            },
            {
              label: "系统内存",
              value: `可用 ${formatBytes(diagnostics.memory.systemFree)} / 共 ${formatBytes(diagnostics.memory.systemTotal)}`,
            },
            { label: "Node 版本", value: diagnostics.runtime.node },
            {
              label: "操作系统",
              value: `${diagnostics.runtime.platform} · ${diagnostics.runtime.arch}`,
            },
            { label: "CPU 核心", value: `${diagnostics.runtime.cpuCount} 核` },
            { label: "主机名", value: diagnostics.runtime.hostname },
            { label: "进程运行时长", value: formatDuration(diagnostics.runtime.processUptime) },
            { label: "系统运行时长", value: formatDuration(diagnostics.runtime.systemUptime) },
            {
              label: "数据库文件",
              value:
                diagnostics.database.kind === "external"
                  ? "外部数据库"
                  : diagnostics.database.bytes === null
                    ? "无法读取"
                    : formatBytes(diagnostics.database.bytes),
            },
          ].map((item) => (
            <div key={item.label} className="panel-muted">
              <dt className="text-xs text-ink-muted">{item.label}</dt>
              <dd className="mt-1 break-all font-medium">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

/**
 * 后台设置页。
 * @returns 页面内容
 */
export default function AdminSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-parchment" />
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-72 rounded-[18px] bg-parchment" />
            <div className="h-72 rounded-[18px] bg-parchment" />
          </div>
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
