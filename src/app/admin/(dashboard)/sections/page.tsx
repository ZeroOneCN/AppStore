import { connection } from "next/server";
import { Suspense } from "react";
import { SectionManager } from "@/components/admin/section-manager";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";
import { listSections } from "@/server/services/section.service";

/**
 * 分区管理数据区：读取全部分区（含停用）并渲染管理面板。
 * @returns 分区管理界面
 */
async function SectionsContent() {
  await connection();
  await requireAdminPage("/admin/sections");
  const sections = await listSections();

  return (
    <div className="w-full">
      <PageHeader
        title="分区管理"
        description="维护应用分区（平台），决定应用是否有安装包与版本"
      />
      <SectionManager sections={sections} />
    </div>
  );
}

/**
 * 分区管理页。
 * @returns 页面内容
 */
export default function AdminSectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-black/[0.06] dark:bg-white/10" />
          <div className="h-40 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
          <div className="h-64 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
        </div>
      }
    >
      <SectionsContent />
    </Suspense>
  );
}
