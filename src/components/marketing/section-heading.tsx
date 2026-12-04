import type { ReactNode } from "react";

/**
 * 区块标题：小号 eyebrow + 衬线 H2 + 可选引导文案。
 * @param props.eyebrow 区块编号与名称，如「01 / 是什么」
 * @param props.title 区块标题
 * @param props.description 引导说明
 * @param props.children 需要追加在说明后的内容
 * @returns 标题结构
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mk-band__head">
      <p className="mk-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  );
}
