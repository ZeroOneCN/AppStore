"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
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

/** 弹窗内可聚焦元素选择器，用于 Tab 焦点循环 */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const ToastContext = createContext<ToastApi | null>(null);
const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/** 每种提示的配色与图标路径 */
const VARIANT_STYLE: Record<ToastVariant, { modifier: string; path: string }> = {
  success: {
    modifier: "app-toast--success",
    path: "M20 6 9 17l-5-5",
  },
  error: {
    modifier: "app-toast--error",
    path: "M12 8v5m0 3.5h.01M12 3l9 16H3l9-16Z",
  },
  info: {
    modifier: "",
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
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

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

  // 确认弹窗打开时：锁定背景滚动、接管焦点、Esc 取消、Tab 在弹窗内循环
  useEffect(() => {
    if (!request) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rootEl = document.documentElement;
    const previousOverflow = document.body.style.overflow;
    const previousRootOverflow = rootEl.style.overflow;
    document.body.style.overflow = "hidden";
    rootEl.style.overflow = "hidden";

    // 打开时把焦点移入弹窗，读屏会立即播报标题与描述
    panelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
        return;
      }
      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      rootEl.style.overflow = previousRootOverflow;
      // 关闭后把焦点归还给触发按钮，避免键盘用户丢失位置
      restoreFocusRef.current?.focus();
      restoreFocusRef.current = null;
    };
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
                className={`toast-enter pointer-events-auto relative w-full max-w-md overflow-hidden app-toast ${style.modifier}`}
              >
                <div className="flex items-start gap-3 px-4 py-3.5">
                  <span className="app-toast__icon grid size-8 shrink-0 place-items-center rounded-full">
                    <svg
                      viewBox="0 0 24 24"
                      className="size-4"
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
                  <p className="min-w-0 flex-1 pt-1 text-[13.5px] leading-6">
                    {toast.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => dismiss(toast.id)}
                    aria-label="关闭提示"
                    className="app-toast__close grid size-7 shrink-0 place-items-center rounded-full transition"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
                <span
                  className="toast-progress app-toast__bar absolute bottom-0 left-0 h-[3px] w-full"
                  style={{ "--toast-duration": `${TOAST_DURATION}ms` } as React.CSSProperties}
                />
              </div>
            );
          })}
        </div>

        {request ? (
          <div
            className="confirm-backdrop app-confirm-backdrop fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={request.description ? descId : undefined}
            onClick={() => finish(false)}
          >
            <div
              ref={panelRef}
              tabIndex={-1}
              className="confirm-panel app-confirm-panel w-full max-w-sm p-6 outline-none"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`app-confirm__icon grid size-10 shrink-0 place-items-center rounded-full ${
                    request.danger ? "app-confirm__icon--danger" : ""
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
                  <h2 id={titleId} className="app-confirm__title text-[19px]">{request.title}</h2>
                  {request.description ? (
                    <p id={descId} className="app-confirm__desc mt-1.5 text-[13px] leading-6">
                      {request.description}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => finish(false)}
                  className="feedback-btn feedback-btn--secondary"
                >
                  {request.cancelText ?? "取消"}
                </button>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className={`feedback-btn ${
                    request.danger ? "feedback-btn--danger" : "feedback-btn--primary"
                  }`}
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
