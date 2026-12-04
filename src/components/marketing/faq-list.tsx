/** 常见问题：直接渲染答案，不做折叠 */
const FAQ_ITEMS = [
  {
    question: "接入需要引入 SDK 吗？",
    answer:
      "不需要。更新检查是标准 HTTP 接口，任何能发请求的客户端都能接入；文档里提供 Kotlin、Flutter、React Native、Node.js 示例。",
  },
  {
    question: "下载链接会过期吗？",
    answer:
      "默认 30 分钟有效，避免安装包被长期外链。客户端续传失败时会重新换取地址再继续下载。",
  },
  {
    question: "安装包存放在哪里？",
    answer: "存放在服务器本地磁盘的存储目录，数据库只保存元信息；迁移时打包存储目录即可。",
  },
  {
    question: "私有应用怎么分发？",
    answer:
      "把可见性设为私有即可。私有应用不会出现在公开列表与公开接口，只有归属开发者和管理员能访问。",
  },
  {
    question: "能统计安装与设备吗？",
    answer:
      "可以。客户端按设备标识上报安装与版本快照，后台按设备去重，并提供访问、下载、安装与版本分布统计。",
  },
  {
    question: "支持脚本或流水线发布吗？",
    answer:
      "支持。开发者可以自助签发 API Key，通过 Bearer 鉴权调用上传与版本接口，把发布接进 CI。",
  },
];

/**
 * 双列问答列表，标题保持 h3 层级，答案常驻展示。
 * @returns 问答结构
 */
export function FaqList() {
  return (
    <div className="mk-faq">
      {FAQ_ITEMS.map((item) => (
        <div className="mk-qa" key={item.question}>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
        </div>
      ))}
    </div>
  );
}
