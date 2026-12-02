import { DocsEmbedded } from "@/app/(public)/docs/page";
import { PageHeader } from "@/components/page-header";

/**
 * 开发者后台接入文档：直接内嵌文档内容，不跳转外部页面。
 * @returns 文档页
 */
export default function DeveloperDocsPage() {
  return (
    <div className="w-full">
      <PageHeader
        title="接入文档"
        description="推荐接入一站式同步接口：一次请求完成更新检查与统计上报；另附单点更新检查、增量更新（OTA）补丁、安装上报与版本扫描说明，含 cURL、Java、Kotlin、Flutter、React Native、Node.js、Python、Go 与 C# 示例；脚本发布可参考「开发接口与脚本接入」（API Key / Bearer、上传参数、版本元信息修改与截图排序）"
      />
      <DocsEmbedded />
    </div>
  );
}
