"use client";

import { useEffect, useId, useRef, useState } from "react";

/** 下拉选项 */
export interface SelectOption {
  value: string;
  label: string;
  /** 选项下方的补充说明 */
  hint?: string;
  /** 是否禁用该项（如已被其他位置选中） */
  disabled?: boolean;
}

/**
 * 自绘下拉选择器，替代浏览器原生 select，保证菜单、悬停与选中态与全站一致。
 * 支持受控与非受控两种用法；传入 name 时渲染隐藏输入，可直接参与表单提交。
 * @param props.value 受控值
 * @param props.defaultValue 非受控初始值
 * @param props.onChange 选项变化回调
 * @param props.options 选项列表
 * @param props.name 表单字段名，提供后渲染隐藏 input
 * @param props.placeholder 未选择时的占位文案
 * @param props.disabled 是否禁用
 * @param props.ariaLabel 无障碍名称
 * @param props.id 触发按钮 id
 * @param props.className 外层宽度等布局类
 * @param props.menuClassName 弹层附加类，用于控制对齐与宽度
 * @returns 下拉组件
 */
export function Select({
  value: controlledValue,
  defaultValue = "",
  onChange,
  options,
  name,
  placeholder = "请选择",
  disabled = false,
  ariaLabel,
  id,
  className = "",
  menuClassName = "",
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: SelectOption[];
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  className?: string;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [innerValue, setInnerValue] = useState(defaultValue);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const value = controlledValue ?? innerValue;
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  // 点击外部或按 Esc 关闭弹层
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent): void {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  /**
   * 打开弹层并把高亮定位到当前选中项。
   * @returns 无
   */
  function openMenu(): void {
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }

  /**
   * 选中某个值并关闭弹层。
   * @param next 新值
   * @returns 无
   */
  function commit(next: string): void {
    if (controlledValue === undefined) setInnerValue(next);
    onChange?.(next);
    setOpen(false);
    buttonRef.current?.focus();
  }

  /**
   * 触发按钮的键盘交互：上下移动、回车确认、Esc 关闭。
   * @param event 键盘事件
   * @returns 无
   */
  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (disabled) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((current) => {
        const base = current < 0 ? (selectedIndex >= 0 ? selectedIndex : 0) : current;
        let next = base;
        // 跳过被禁用的选项
        for (let i = 0; i < options.length; i += 1) {
          next = Math.min(options.length - 1, Math.max(0, next + step));
          if (!options[next]?.disabled) break;
        }
        return next;
      });
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      const option = options[activeIndex];
      if (option && !option.disabled) commit(option.value);
      return;
    }

    if (event.key === "Escape") setOpen(false);
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        data-open={open}
        onClick={() => {
          if (open) setOpen(false);
          else openMenu();
        }}
        onKeyDown={handleKeyDown}
        className="select-trigger"
      >
        <span className={`truncate ${selected ? "" : "text-ink-muted/70"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <svg
          viewBox="0 0 24 24"
          className={`size-4 shrink-0 text-ink-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {name ? <input type="hidden" name={name} value={value} /> : null}

      {open ? (
        <div id={listboxId} role="listbox" className={`menu-panel ${menuClassName}`}>
          {options.map((option, index) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={active}
                disabled={option.disabled}
                onClick={() => {
                  if (!option.disabled) commit(option.value);
                }}
                onMouseEnter={() => setActiveIndex(index)}
                className={`menu-item ${index === activeIndex ? "bg-parchment" : ""} ${
                  active ? "font-medium text-brand" : ""
                } ${option.disabled ? "cursor-not-allowed opacity-40 hover:bg-transparent" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.hint ? (
                    <span className="mt-0.5 block truncate text-[11px] leading-4 text-ink-muted">
                      {option.hint}
                    </span>
                  ) : null}
                </span>
                {active ? (
                  <svg
                    viewBox="0 0 24 24"
                    className="size-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
