/**
 * 品牌尖刺标记：四向放射的星形描边，作为营销页品牌前缀与内容标记。
 * @param props.className 额外样式类
 * @returns 内联 SVG 标记
 */
export function SpikeMark({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </svg>
  );
}
