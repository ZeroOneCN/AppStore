"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/** 提示类型 */
export type ToastVariant = "success" | "error" | "info";

/** 单条提示 */
interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

/** 确认弹窗选项 */
export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  /** 危险操作使用红色主按钮 */
  danger?: boolean;
}

/** 内部确认请求，附带 Promise 结果回调 */
interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/** 对外暴露的提示方法 */
export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

/** 提示自动关闭时长（毫秒） */
const TOAST_DURATION = 3600;

const ToastContext = createContext<ToastApi | null>(null);
const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/** 每种提示的配色与图标路径 */
const VARIANT_STYLE: Record<
  ToastVariant,
  { iconClass: string; barClass: string; path: string }
> = {
  success: {
    iconClass: "bg-gradient-to-br from-emerald-500 to-emerald-600",
    barClass: "bg-emerald-500",
    path: "M20 6 9 17l-5-5",
  },
  error: {
    iconClass: "bg-gradient-to-br from-rose-500 to-rose-600",
    barClass: "bg-rose-500",
    path: "M12 8v5m0 3.5h.01M12 3l9 16H3l9-16Z",
  },
  info: {
    iconClass: "bg-gradient-to-br from-brand to-brand-deep",
    barClass: "bg-brand",
    path: "M12 11v5m0-8.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  },
};

/**
 * 全局反馈提供者：统一托管自定义提示与确认弹窗。
 * 说明：渲染在 body 顶层，固定定位不受后台毛玻璃容器影响。
 * @param props.children 页面内容
 * @returns 反馈上下文与挂载点
 */
export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const requestRef = useRef<ConfirmRequest | null>(null);

  // 卸载时清理所有提示定时器
  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  /**
   * 关闭单条提示。
   * @param id 提示 ID
   * @returns 无
   */
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  /**
   * 追加一条提示，最多同时展示 4 条。
   * @param message 提示文案
   * @param variant 提示类型
   * @returns 无
   */
  const push = useCallback(
    (message: string, variant: ToastVariant) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), TOAST_DURATION),
      );
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message: string) => push(message, "success"),
      error: (message: string) => push(message, "error"),
      info: (message: string) => push(message, "info"),
    }),
    [push],
  );

  /** 打开确认弹窗，返回用户是否确认 */
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        const next: ConfirmRequest = { ...options, resolve };
        requestRef.current = next;
        setRequest(next);
      }),
    [],
  );

  /**
   * 结束确认请求并回传结果。
   * @param confirmed 是否确认
   * @returns 无
   */
  const finish = useCallback((confirmed: boolean) => {
    const current = requestRef.current;
    requestRef.current = null;
    setRequest(null);
    current?.resolve(confirmed);
  }, []);

  // 确认弹窗打开时支持 Esc 取消
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request, finish]);

  return (
    <ToastContext.Provider value={api}>
      <ConfirmContext.Provider value={confirm}>
        {children}

        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex flex-col items-center gap-2 px-4"
        >
          {toasts.map((toast) => {
            const style = VARIANT_STYLE[toast.variant];
            return (
              <div
                key={toast.id}
                role="status"
                className="toast-enter pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-black/[0.07] bg-white/95 shadow-[0_24px_60px_-28px_rgba(10,22,60,0.5)] backdrop-blur-xl dark:border-white/10 dark:bg-[#1c1c1e]/95"
              >
                <div className="flex items-start gap-3 px-4 py-3.5">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white shadow-sm ${style.iconClass}`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d={style.path} />
                    </svg>
                  </span>
                  <p className="min-w-0 flex-1 pt-1 text-sm leading-6 text-neutral-800 dark:text-neutral-100">
                    {toast.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => dismiss(toast.id)}
                    aria-label="关闭提示"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-neutral-400 transition hover:bg-black/[0.05] hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
                <span
                  className={`toast-progress absolute bottom-0 left-0 h-0.5 w-full ${style.barClass}`}
                  style={{ "--toast-duration": `${TOAST_DURATION}ms` } as React.CSSProperties}
                />
              </div>
            );
          })}
        </div>

        {request ? (
          <div
            className="confirm-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-black/35 p-4 backdrop-blur-[2px] sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label={request.title}
            onClick={() => finish(false)}
          >
            <div
              className="confirm-panel w-full max-w-sm rounded-[22px] border border-black/[0.06] bg-white p-6 shadow-[0_30px_70px_-30px_rgba(10,22,60,0.55)] dark:border-white/10 dark:bg-[#1c1c1e]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${
                    request.danger
                      ? "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                      : "bg-brand/10 text-brand dark:bg-brand/20"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d={request.danger ? "M12 8v5m0 3.5h.01M12 3l9 16H3l9-16Z" : "M12 11v5m0-8.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"} />
                  </svg>
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight">{request.title}</h2>
                  {request.description ? (
                    <p className="mt-1.5 text-sm leading-6 text-neutral-500 dark:text-neutral-400">
                      {request.description}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => finish(false)} className="btn-secondary">
                  {request.cancelText ?? "取消"}
                </button>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className={
                    request.danger
                      ? "inline-flex min-h-10 items-center justify-center rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_-12px_rgba(225,29,72,0.9)] transition hover:bg-rose-700 active:scale-[0.98]"
                      : "btn-primary"
                  }
                >
                  {request.confirmText ?? "确定"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </ConfirmContext.Provider>
    </ToastContext.Provider>
  );
}

/**
 * 读取全局提示方法。
 * @returns success / error / info
 * @throws 未挂载 FeedbackProvider 时抛出异常
 */
export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast 必须在 FeedbackProvider 内使用");
  return context;
}

/**
 * 读取自定义确认弹窗方法，返回 Promise<boolean>。
 * @returns 确认函数
 * @throws 未挂载 FeedbackProvider 时抛出异常
 */
export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error("useConfirm 必须在 FeedbackProvider 内使用");
  return context;
}
