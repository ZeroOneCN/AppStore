"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  AnalyticsBreakdown,
  AnalyticsOverview,
  AnalyticsTopApp,
} from "@/server/services/analytics.service";
import type { VersionInsights } from "@/server/services/device-version.service";

/**
 * 统一的展开/收起按钮。
 * @param props.expanded 当前是否展开
 * @param props.total 总条数
 * @param props.onToggle 切换回调
 * @param props.unit 数量单位，如「条」「台」「个」
 * @returns 底部操作条
 */
function ExpandFooter({
  expanded,
  total,
  onToggle,
  unit,
}: {
  expanded: boolean;
  total: number;
  onToggle: () => void;
  unit: string;
}) {
  return (
    <div className="border-t border-hairline px-4 py-2.5">
      <button type="button" onClick={onToggle} className="btn-ghost btn-xs" aria-expanded={expanded}>
        {expanded ? "收起" : `展开全部 ${total} ${unit}`}
      </button>
    </div>
  );
}

/**
 * 分布列表卡片：默认展示前 N 条，剩余条目在原位展开。
 * @param props.title 标题
 * @param props.items 分布数据
 * @param props.emptyText 空态文案
 * @param props.unit 数量单位
 * @param props.initialCount 默认展示条数
 * @returns 分布卡片
 */
export function ExpandableBreakdown({
  title,
  items,
  emptyText,
  unit = "",
  initialCount = 6,
}: {
  title: string;
  items: AnalyticsBreakdown[];
  emptyText: string;
  unit?: string;
  initialCount?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const max = Math.max(1, ...items.map((item) => item.count));
  const visible = expanded ? items : items.slice(0, initialCount);

  return (
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>{title}</h2>
        <span className="ml-auto text-[11px] text-ink-muted">共 {items.length} 项</span>
      </div>

      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-ink-muted">{emptyText}</p>
      ) : (
        <>
          <div className="console-panel__body">
            <ul className="space-y-3">
              {visible.map((item) => (
                <li key={`${item.name}-${item.hint ?? ""}`}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{item.name}</span>
                      {item.hint ? (
                        <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                          {item.hint}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-muted">
                      {item.count.toLocaleString("zh-CN")}
                      {unit}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--claude-strong)]">
                    <div
                      className="h-full rounded-full bg-[var(--claude-coral)]/75"
                      style={{ width: `${Math.max(4, (item.count / max) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {items.length > initialCount ? (
            <ExpandFooter
              expanded={expanded}
              total={items.length}
              onToggle={() => setExpanded((value) => !value)}
              unit="条"
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * 最近活跃设备：默认展示最近 N 台，其余原位展开。
 * @param props.devices 设备明细
 * @param props.initialCount 默认展示台数
 * @returns 设备表格
 */
export function ExpandableDeviceTable({
  devices,
  initialCount = 10,
}: {
  devices: AnalyticsOverview["deviceList"];
  initialCount?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? devices : devices.slice(0, initialCount);

  return (
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>最近活跃设备</h2>
        <span className="ml-auto text-[11px] text-ink-muted">共 {devices.length} 台 · 按 MAC 去重</span>
      </div>

      {devices.length === 0 ? (
        <p className="px-5 py-10 text-center text-[13px] text-ink-muted">
          暂无安装上报，客户端上报 MAC 后会在这里按设备聚合
        </p>
      ) : (
        <>
          <div className="console-table-wrap">
            <table className="console-table">
              <thead>
                <tr>
                  <th>设备型号</th>
                  <th>系统</th>
                  <th>设备标识</th>
                  <th className="is-right">安装次数</th>
                  <th className="is-right">最近上报</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((device, index) => (
                  <tr key={`${device.identity}:${device.deviceModel}:${index}`}>
                    <td className="max-w-[200px] truncate">{device.deviceModel}</td>
                    <td className="max-w-[180px] truncate is-muted">{device.osVersion}</td>
                    <td className="font-mono text-[11px] is-muted">{device.identity}</td>
                    <td className="is-right">{device.installs}</td>
                    <td className="is-right is-muted">{device.lastSeenAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {devices.length > initialCount ? (
            <ExpandFooter
              expanded={expanded}
              total={devices.length}
              onToggle={() => setExpanded((value) => !value)}
              unit="台"
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * 应用表现排行：默认展示前 N 个，其余原位展开。
 * @param props.apps 应用排行
 * @param props.appHrefBase 应用详情链接前缀
 * @param props.initialCount 默认展示个数
 * @returns 排行面板
 */
export function ExpandableAppRanking({
  apps,
  appHrefBase,
  initialCount = 8,
}: {
  apps: AnalyticsTopApp[];
  appHrefBase: string;
  initialCount?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? apps : apps.slice(0, initialCount);

  return (
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>应用表现排行</h2>
        <span className="ml-auto text-[11px] text-ink-muted">
          PV + 下载 + 安装 · 共 {apps.length} 个
        </span>
      </div>

      {apps.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted">
          还没有统计数据，分享应用页面或安装包后会在这里累计
        </p>
      ) : (
        <>
          {/* 手机端改用紧凑卡片行，避免横向滚动表格 */}
          <div className="divide-y divide-hairline md:hidden">
            {visible.map((app) => (
              <Link
                key={app.id}
                href={`${appHrefBase}/${app.id}`}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-[var(--claude-soft)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{app.name}</p>
                  <p className="truncate text-[11px] text-ink-muted">/{app.slug}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-[10px] text-ink-muted">
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.pv}
                    </span>
                    PV
                  </span>
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.downloads}
                    </span>
                    下载
                  </span>
                  <span className="text-center">
                    <span className="block text-sm font-medium tabular-nums text-ink">
                      {app.installs}
                    </span>
                    安装
                  </span>
                </div>
              </Link>
            ))}
          </div>

          <div className="console-table-wrap hidden md:block">
            <table className="console-table">
              <thead>
                <tr>
                  <th>应用</th>
                  <th className="is-right">PV</th>
                  <th className="is-right">下载</th>
                  <th className="is-right">安装</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <Link
                        href={`${appHrefBase}/${app.id}`}
                        className="font-medium transition hover:text-[var(--claude-coral-active)]"
                      >
                        {app.name}
                      </Link>
                      <span className="ml-2 text-xs text-ink-muted">/{app.slug}</span>
                    </td>
                    <td className="is-right">{app.pv}</td>
                    <td className="is-right">{app.downloads}</td>
                    <td className="is-right">{app.installs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {apps.length > initialCount ? (
            <ExpandFooter
              expanded={expanded}
              total={apps.length}
              onToggle={() => setExpanded((value) => !value)}
              unit="个"
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * 版本分布卡片：默认展示前 N 个版本，其余原位展开。
 * @param props.insights 版本分布数据
 * @param props.initialRows 默认展示版本数
 * @param props.initialApps 默认展示升级覆盖应用数
 * @returns 版本分布卡片
 */
export function ExpandableVersionCard({
  insights,
  initialRows = 5,
  initialApps = 4,
}: {
  insights: VersionInsights;
  initialRows?: number;
  initialApps?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? insights.rows : insights.rows.slice(0, initialRows);
  const apps = expanded ? insights.apps : insights.apps.slice(0, initialApps);
  const hasMore = insights.rows.length > initialRows || insights.apps.length > initialApps;

  return (
    <section className="console-panel">
      <div className="console-panel__head">
        <h2>版本分布</h2>
        <span className="ml-auto text-[11px] text-ink-muted">近 {insights.days} 天客户端上报</span>
      </div>
      <div className="console-panel__body">
        {!insights.hasData ? (
          <p className="mt-6 text-center text-xs leading-6 text-ink-muted">
            客户端扫描本机已安装版本后会上报，这里显示每个旧版本还有多少设备在用
          </p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-3 gap-2 rounded-[10px] bg-[var(--claude-soft)] px-3 py-3 text-center">
              <div>
                <dt className="text-[10px] text-ink-muted">活跃设备</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{insights.activeDevices}</dd>
              </div>
              <div>
                <dt className="text-[10px] text-ink-muted">最新版记录</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--claude-coral-active)]">
                  {insights.latestEntries}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-ink-muted">旧版记录</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{insights.staleEntries}</dd>
              </div>
            </dl>

            <ul className="mt-4 space-y-3">
              {rows.map((row) => (
                <li key={`${row.appId}:${row.versionCode}`}>
                  <div className="flex items-start justify-between gap-3 text-xs">
                    <span className="min-w-0">
                      <span className="block truncate">
                        <span className="text-ink">{row.appName}</span>
                        <span className="ml-1.5 text-ink-muted">v{row.versionName}</span>
                        {row.suggestRetire ? (
                          <span className="ml-1.5 rounded-full bg-danger-soft px-1.5 py-0.5 text-[10px] text-danger">
                            建议淘汰
                          </span>
                        ) : row.isCurrent ? (
                          <span className="ml-1.5 rounded-full bg-[var(--claude-soft)] px-1.5 py-0.5 text-[10px] text-[var(--claude-coral-active)]">
                            最新
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        占比 {row.share}% · 版本号 {row.versionCode}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-muted">{row.devices} 台</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--claude-strong)]">
                    <div
                      className={`h-full rounded-full ${
                        row.suggestRetire
                          ? "bg-danger/60"
                          : row.isCurrent
                            ? "bg-[var(--claude-coral)]/75"
                            : "bg-[#e8b93f]"
                      }`}
                      style={{ width: `${Math.max(4, row.share)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>

            {insights.apps.length > 0 ? (
              <div className="mt-5 border-t border-hairline pt-4">
                <p className="text-xs font-medium">升级覆盖</p>
                <ul className="mt-2 space-y-1.5">
                  {apps.map((app) => (
                    <li key={app.appId} className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="min-w-0 truncate text-ink-muted">{app.appName}</span>
                      <span className="shrink-0 tabular-nums text-ink-muted">
                        最新版覆盖 {app.latestShare}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {hasMore ? (
              <div className="-mx-4 mt-4 border-t border-hairline px-4 pt-3">
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className="btn-ghost btn-xs"
                  aria-expanded={expanded}
                >
                  {expanded
                    ? "收起"
                    : `展开全部 ${insights.rows.length} 个版本${
                        insights.apps.length > initialApps ? ` · ${insights.apps.length} 个应用` : ""
                      }`}
                </button>
              </div>
            ) : null}

            <p className="mt-3 text-[11px] leading-5 text-ink-muted">
              占比低于 2% 且发布超过 30 天的旧版本标记为「建议淘汰」，清理前请确认没有强制回滚需求。
            </p>
          </>
        )}
      </div>
    </section>
  );
}
