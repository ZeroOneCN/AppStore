import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

/** Markdown 文本组件属性 */
interface MarkdownTextProps {
  /** Markdown 原文 */
  content: string;
  /** 追加在外层容器上的类名 */
  className?: string;
}

/**
 * 渲染 Markdown 长文本（应用介绍等）。
 *
 * 默认不解析原始 HTML，避免注入风险；支持 GFM 表格、任务列表与软换行。
 * @param props 组件属性
 * @returns 带站点排版的 Markdown 内容
 */
export function MarkdownText({ content, className }: MarkdownTextProps) {
  return (
    <div
      className={`max-w-3xl break-words text-[15px] leading-7 text-ink-muted [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-4 [&_blockquote]:text-ink-muted [&_code]:rounded [&_code]:bg-parchment [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_del]:line-through [&_em]:italic [&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:text-[22px] [&_h1]:font-semibold [&_h1]:text-ink [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:text-ink [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-[16px] [&_h3]:font-semibold [&_h3]:text-ink [&_h4]:mt-4 [&_h4]:mb-2 [&_h4]:text-[15px] [&_h4]:font-semibold [&_h4]:text-ink [&_hr]:my-5 [&_hr]:border-hairline [&_img]:my-3 [&_img]:max-w-full [&_img]:rounded-xl [&_li]:my-1 [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2.5 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-parchment [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-semibold [&_strong]:text-ink [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_tbody]:align-top [&_td]:border [&_td]:border-hairline [&_td]:px-3 [&_td]:py-2 [&_th]:border [&_th]:border-hairline [&_th]:bg-parchment [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-ink [&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-5 ${className ?? ""}`}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>{content}</ReactMarkdown>
    </div>
  );
}
