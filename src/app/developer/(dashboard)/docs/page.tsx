import { connection } from "next/server";
import { Suspense } from "react";
import { DocsEmbedded } from "@/app/(public)/docs/page";
import { PageHeader } from "@/components/page-header";
import { requireDeveloperPage } from "@/server/http/guards";

/**
 * 开发者接入文档数据区，复用公开文档的内嵌视图。
 * @returns 文档页面
 */
async function DeveloperDocsContent() {
  await connection();
  await requireDeveloperPage("/developer/docs");

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="资源"
        title="接入文档"
        description="推荐接入一站式同步接口：一次请求完成更新检查与统计上报；另附单点更新检查、增量更新（OTA）补丁、安装上报与版本扫描说明"
      />
      <DocsEmbedded />
    </div>
  );
}

/**
 * 开发者接入文档页。
 * @returns 页面内容
 */
export default function DeveloperDocsPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4">
          <div className="h-3 w-16 rounded bg-parchment" />
          <div className="h-9 w-48 rounded-[11px] bg-parchment" />
          <div className="h-4 w-80 max-w-full rounded bg-parchment" />
          <div className="mt-6 h-80 rounded-[12px] bg-parchment" />
        </div>
      }
    >
      <DeveloperDocsContent />
    </Suspense>
  );
}
