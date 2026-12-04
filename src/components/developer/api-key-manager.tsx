"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { errorMessageOf } from "@/components/admin/ui";
import { useConfirm } from "@/components/ui/feedback";

/** API Key 列表条目，与服务端返回结构一致 */
interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  scope: "FULL" | "READ";
  appId: string | null;
  appName: string | null;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** 可签发 Key 的应用选项 */
interface AppOption {
  id: string;
  name: string;
}

/** 单开发者最多可持有的有效 Key 数量 */
const MAX_KEYS = 10;

/** 有效期选项：值表示天数，0 为永久 */
const EXPIRY_OPTIONS = [
  { value: "0", label: "永久有效" },
  { value: "30", label: "30 天" },
  { value: "90", label: "90 天" },
];

/**
 * 判断 Key 是否已过期。
 * @param item Key 条目
 * @returns 已过期返回 true
 */
function isExpired(item: ApiKeyItem): boolean {
  return Boolean(item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now());
}

/**
 * 开发者 API 密钥管理：列出现有 Key、签发新 Key（明文仅展示一次）、轮换与吊销。
 * 支持限定单个应用、设置有效期，便于 CI 场景收窄泄露面。
 * @returns 密钥管理卡片
 */
export function ApiKeyManager() {
  const confirm = useConfirm();
  const [items, setItems] = useState<ApiKeyItem[]>([]);
  const [apps, setApps] = useState<AppOption[]>([]);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"FULL" | "READ">("FULL");
  const [appId, setAppId] = useState("");
  const [expiresIn, setExpiresIn] = useState("0");
  const [issued, setIssued] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const activeCount = items.filter((item) => !item.revokedAt).length;

  /**
   * 拉取当前账号的 API Key 列表与应用选项。
   * @returns 无
   */
  async function load(): Promise<void> {
    try {
      const [keysResponse, appsResponse] = await Promise.all([
        fetch("/api/dev/api-keys", { cache: "no-store" }),
        fetch("/api/dev/apps", { cache: "no-store" }),
      ]);
      const payload = await keysResponse.json().catch(() => null);
      if (!keysResponse.ok) {
        setError(errorMessageOf(payload, "加载 API 密钥失败"));
        return;
      }
      setItems(Array.isArray(payload?.keys) ? payload.keys : []);

      const appsPayload = await appsResponse.json().catch(() => null);
      if (appsResponse.ok && Array.isArray(appsPayload?.items)) {
        setApps(
          appsPayload.items.map((item: { id: string; name: string }) => ({
            id: item.id,
            name: item.name,
          })),
        );
      }
      setError("");
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // 首次进入时异步拉取列表，状态更新发生在 await 之后
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  /**
   * 签发一枚新的 API Key，明文只在本次响应中返回。
   * @returns 无
   */
  async function createKey(): Promise<void> {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const expiresAt =
        expiresIn === "0"
          ? null
          : new Date(Date.now() + Number(expiresIn) * 86_400_000).toISOString();
      const response = await fetch("/api/dev/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "默认密钥",
          scope,
          appId: appId || null,
          expiresAt,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessageOf(payload, "签发失败"));
        return;
      }
      setIssued(payload.key);
      setName("");
      setNotice("密钥已签发，请立即复制保存，关闭后无法再次查看明文。");
      await load();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  /**
   * 吊销指定 Key，吊销后立即失效。
   * @param id Key ID
   * @returns 无
   */
  async function revokeKey(id: string): Promise<void> {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/dev/api-keys/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        setError(errorMessageOf(payload, "吊销失败"));
        return;
      }
      setNotice("密钥已吊销，后续请求将立即失效。");
      await load();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  /**
   * 轮换指定 Key：旧 Key 立即失效，新 Key 沿用相同的范围、应用与有效期。
   * @param item Key 条目
   * @returns 无
   */
  async function rotateKey(item: ApiKeyItem): Promise<void> {
    if (pending) return;
    const ok = await confirm({
      title: "轮换这枚密钥？",
      description: `「${item.name}」的旧密钥会立即失效，请确保可以同步更新使用方配置。`,
      confirmText: "轮换",
    });
    if (!ok) return;

    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/dev/api-keys/${item.id}/rotate`, { method: "POST" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessageOf(payload, "轮换失败"));
        return;
      }
      setIssued(payload.key);
      setNotice("已生成新密钥，旧密钥立即失效，请复制并更新使用方。");
      await load();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  /**
   * 复制明文 Key 到剪贴板。
   * @returns 无
   */
  async function copyKey(): Promise<void> {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued);
      setNotice("已复制到剪贴板。");
    } catch {
      setError("复制失败，请手动选中后复制");
    }
  }

  return (
    <section className="surface mt-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">API 密钥</h2>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            用于脚本调用 /api/dev 接口，请求头携带 Authorization: Bearer ak_xxx；可限定单个应用与有效期，只读密钥仅能查询；明文只在签发时展示一次，数据库仅保存摘要。
          </p>
        </div>
        <span className="rounded-full bg-parchment px-2.5 py-1 text-[11px] text-ink-muted tabular-nums">
          已持有 {activeCount} / {MAX_KEYS}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-[200px] flex-1">
          <span className="mb-1.5 block text-sm font-medium">备注名称</span>
          <input
            className="input-apple"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：CI 发布脚本"
            maxLength={32}
          />
        </label>
        <label>
          <span className="mb-1.5 block text-sm font-medium">权限</span>
          <select
            className="input-apple"
            value={scope}
            onChange={(event) => setScope(event.target.value === "READ" ? "READ" : "FULL")}
          >
            <option value="FULL">完整（读写）</option>
            <option value="READ">只读（仅查询）</option>
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-sm font-medium">应用范围</span>
          <select
            className="input-apple"
            value={appId}
            onChange={(event) => setAppId(event.target.value)}
          >
            <option value="">全部可访问应用</option>
            {apps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-sm font-medium">有效期</span>
          <select
            className="input-apple"
            value={expiresIn}
            onChange={(event) => setExpiresIn(event.target.value)}
          >
            {EXPIRY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn-primary"
          onClick={() => void createKey()}
          disabled={pending || activeCount >= MAX_KEYS}
        >
          {pending ? "处理中…" : "签发密钥"}
        </button>
      </div>

      {issued ? (
        <div className="mt-4 rounded-[11px] border border-brand/30 bg-brand-soft px-4 py-3">
          <p className="text-xs font-medium text-brand">新密钥（仅展示这一次）</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 break-all font-mono text-[12px] text-ink">{issued}</code>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" className="btn-secondary btn-sm" onClick={() => void copyKey()}>
                复制
              </button>
              <button type="button" className="btn-quiet btn-sm" onClick={() => setIssued(null)}>
                我已保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}
      {notice && !error ? <p className="mt-3 text-xs text-emerald-700">{notice}</p> : null}

      <div className="mt-4 space-y-2">
        {loading ? (
          <p className="text-xs text-ink-muted">加载中…</p>
        ) : items.length === 0 ? (
          <p className="rounded-[11px] border border-dashed border-hairline px-4 py-6 text-center text-xs text-ink-muted">
            还没有 API 密钥，签发后即可在脚本中使用。
          </p>
        ) : (
          items.map((item) => {
            const expired = isExpired(item);
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-hairline px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">
                    {item.name}
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-normal ${
                        item.scope === "READ"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-brand-soft text-brand"
                      }`}
                    >
                      {item.scope === "READ" ? "只读" : "完整"}
                    </span>
                    {item.appName ? (
                      <span className="ml-2 rounded-full bg-parchment px-2 py-0.5 text-[10px] font-normal text-ink-muted">
                        应用：{item.appName}
                      </span>
                    ) : (
                      <span className="ml-2 rounded-full bg-parchment px-2 py-0.5 text-[10px] font-normal text-ink-muted">
                        全部应用
                      </span>
                    )}
                    {item.revokedAt ? (
                      <span className="ml-2 rounded-full bg-parchment px-2 py-0.5 text-[10px] font-normal text-ink-muted">
                        已吊销
                      </span>
                    ) : expired ? (
                      <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-normal text-danger">
                        已过期
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                    {item.prefix}••••••••
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    创建于 {formatDateTime(item.createdAt)}
                    {item.expiresAt ? ` · 到期 ${formatDateTime(item.expiresAt)}` : " · 永久有效"}
                    {item.lastUsedAt ? ` · 最近使用 ${formatDateTime(item.lastUsedAt)}` : " · 尚未使用"}
                  </p>
                </div>
                {item.revokedAt ? null : (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className="rounded-full bg-brand-soft px-3 py-1 text-[11px] font-medium text-brand transition hover:bg-brand/15 disabled:opacity-50"
                      onClick={() => void rotateKey(item)}
                      disabled={pending || expired}
                    >
                      轮换
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-danger-soft px-3 py-1 text-[11px] font-medium text-danger transition hover:bg-danger-soft-strong"
                      onClick={() => void revokeKey(item.id)}
                      disabled={pending}
                    >
                      吊销
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
