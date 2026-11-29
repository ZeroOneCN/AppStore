"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

/** 统一登录响应 */
type LoginResponse = {
  role?: "admin" | "developer";
  redirectTo?: string;
};

/** 登录锁定截止时间的本地存储键 */
const COOLDOWN_KEY = "appstore.login.cooldownUntil";

/** 同标签页内通知倒计时状态变化的自定义事件 */
const COOLDOWN_EVENT = "appstore:cooldown";

/**
 * 读取本地存储中的锁定截止时间（毫秒时间戳）。
 * @returns 截止时间，未锁定返回 0
 */
function readCooldownDeadline(): number {
  if (typeof window === "undefined") return 0;
  const raw = window.localStorage.getItem(COOLDOWN_KEY);
  const value = raw ? Number(raw) : 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 订阅倒计时变化：每秒刷新一次，同时响应跨标签页与同页写入。
 * @param onChange 变化回调
 * @returns 取消订阅函数
 */
function subscribeCooldown(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, 1000);
  const onStorage = (event: StorageEvent) => {
    if (event.key === COOLDOWN_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(COOLDOWN_EVENT, onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(COOLDOWN_EVENT, onChange);
  };
}

/**
 * 当前秒级时间戳，作为倒计时重渲染的依据。
 * @returns 秒级时间戳
 */
function readNowSecond(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * 服务端渲染时无锁定状态。
 * @returns 0
 */
function readServerSnapshot(): number {
  return 0;
}

/**
 * 写入锁定截止时间并触发订阅刷新。
 * @param seconds 锁定剩余秒数
 * @returns 无
 */
function persistCooldown(seconds: number): void {
  if (typeof window === "undefined" || seconds <= 0) return;
  window.localStorage.setItem(COOLDOWN_KEY, String(Date.now() + seconds * 1000));
  window.dispatchEvent(new Event(COOLDOWN_EVENT));
}

/**
 * 清除锁定状态并触发订阅刷新。
 * @returns 无
 */
function clearCooldown(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(COOLDOWN_KEY);
  window.dispatchEvent(new Event(COOLDOWN_EVENT));
}

/**
 * 从错误响应中提取限流剩余秒数。
 * @param payload 接口返回体
 * @returns 剩余秒数，未限流返回 0
 */
function readRetryAfter(payload: unknown): number {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return 0;
  const details = (payload as { error?: { details?: unknown } }).error?.details;
  if (!details || typeof details !== "object" || !("retryAfterSeconds" in details)) return 0;
  const value = Number((details as { retryAfterSeconds?: unknown }).retryAfterSeconds);
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : 0;
}

/**
 * 将剩余秒数格式化为 mm:ss。
 * @param seconds 剩余秒数
 * @returns 倒计时文本
 */
function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

/**
 * 判断登录目标地址是否属于该角色的控制台区域。
 * @param target 目标路径
 * @param role 角色
 * @returns 允许跳转返回 true
 */
function isAllowedTarget(target: string | null, role: "admin" | "developer"): target is string {
  if (!target || !target.startsWith("/")) return false;
  return role === "admin" ? target.startsWith("/admin") : target.startsWith("/developer");
}

/**
 * 统一登录表单，管理员与开发者共用同一入口，登录后按角色跳转。
 * 触发限流后展示实时倒计时，离开页面再返回会按实际剩余时间继续。
 * @param props.next 登录成功后希望返回的站内路径（仅在角色匹配时生效）
 * @param props.endpoint 登录接口地址
 * @param props.submitLabel 提交按钮文案
 * @returns 登录表单
 */
export function LoginForm({
  next = null,
  endpoint = "/api/auth/login",
  submitLabel = "登录",
}: {
  next?: string | null;
  endpoint?: string;
  submitLabel?: string;
}) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 锁定截止时间与当前时间都来自外部存储，跨页面返回时自动恢复正确剩余时间
  const deadline = useSyncExternalStore(subscribeCooldown, readCooldownDeadline, readServerSnapshot);
  const nowSecond = useSyncExternalStore(subscribeCooldown, readNowSecond, readServerSnapshot);
  const remainingSeconds =
    deadline > 0 && nowSecond > 0
      ? Math.max(0, Math.ceil((deadline - nowSecond * 1000) / 1000))
      : 0;
  const locked = remainingSeconds > 0;

  // 倒计时结束后清理本地存储，避免下次进入仍显示锁定
  useEffect(() => {
    if (deadline > 0 && remainingSeconds === 0 && nowSecond > 0) {
      clearCooldown();
    }
  }, [deadline, remainingSeconds, nowSecond]);

  /**
   * 提交登录请求，成功后按返回的角色进入对应控制台。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (locked) return;

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "error" in payload
            ? String((payload as { error?: { message?: string } }).error?.message ?? "登录失败")
            : "登录失败";

        // 服务端限流时写入截止时间，倒计时按真实时间流逝
        const retryAfter = readRetryAfter(payload);
        if (retryAfter > 0) {
          persistCooldown(retryAfter);
          setError("尝试次数过多，登录已临时锁定");
        } else {
          setError(message);
        }
        return;
      }

      clearCooldown();
      const data = payload as LoginResponse | null;
      const role = data?.role === "developer" ? "developer" : "admin";
      const fallback = role === "admin" ? "/admin/apps" : "/developer/apps";
      const target = isAllowedTarget(next, role) ? next : data?.redirectTo || fallback;

      router.replace(target);
      router.refresh();
    } catch {
      setError("网络异常，请检查连接后重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="username" className="mb-1.5 block text-sm font-medium">
          用户名
        </label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="input-apple"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
          密码
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="input-apple"
        />
      </div>

      {locked ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-500/30 dark:bg-amber-500/10"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-amber-800 dark:text-amber-200">
              登录尝试过多，已暂时锁定
            </span>
            <span className="font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-300">
              {formatCountdown(remainingSeconds)}
            </span>
          </div>
          <p className="mt-1 text-xs leading-6 text-amber-700/90 dark:text-amber-300/80">
            倒计时结束前无法提交；切换页面后再返回，剩余时间会按实际时间继续。
          </p>
        </div>
      ) : error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={loading || locked} className="btn-primary w-full">
        {locked ? `请等待 ${formatCountdown(remainingSeconds)}` : loading ? "登录中…" : submitLabel}
      </button>
    </form>
  );
}
