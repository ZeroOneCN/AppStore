/**
 * 页面标题区：上方短标签、衬线标题、说明与右侧操作。
 * 与控制台页头原语保持一致，桌面端左右分栏，窄屏自动换行。
 * @param props.title 页面标题
 * @param props.description 补充说明
 * @param props.eyebrow 标题上方的短标签
 * @param props.actions 右侧操作区域
 * @returns 标题区结构
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="console-head">
      <div className="min-w-0">
        {eyebrow ? <p className="console-eyebrow">{eyebrow}</p> : null}
        <h1 className="console-title">{title}</h1>
        {description ? <p className="console-lede">{description}</p> : null}
      </div>
      {actions ? <div className="console-head__actions">{actions}</div> : null}
    </div>
  );
}
