/**
 * 表单字段的悬浮说明图标。
 * @param props.text 说明文案
 * @returns 问号图标与悬浮提示
 */
export function HelpTip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex align-middle">
      <span
        tabIndex={0}
        role="img"
        aria-label={text}
        className="grid h-4 w-4 cursor-help place-items-center rounded-full border border-hairline text-[10px] leading-none text-ink-muted outline-none"
      >
        ?
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 hidden w-60 -translate-x-1/2 rounded-[9px] bg-ink px-3 py-2 text-xs font-normal leading-5 text-white group-hover:block group-focus-within:block"
      >
        {text}
      </span>
    </span>
  );
}
