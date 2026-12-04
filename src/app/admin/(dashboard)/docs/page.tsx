import { connection } from "next/server";
import { Suspense } from "react";
import { DocsEmbedded } from "@/app/(public)/docs/page";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";

/**
 * 管理端接入文档数据区。
 * 直接复用公开文档的内嵌视图，避免管理员离开后台查阅接入说明。
 * @returns 文档页面
 */
async function AdminDocsContent() {
  await connection();
  await requireAdminPage();

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="资源"
        title="接入文档"
        description="客户端上报、版本检查与 API 调用的完整说明；开发者后台展示同一份文档"
      />
      <DocsEmbedded />
    </div>
  );
}

/**
 * 管理端接入文档页。
 * @returns 页面内容
 */
export default function AdminDocsPage() {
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
      <AdminDocsContent />
    </Suspense>
  );
}
