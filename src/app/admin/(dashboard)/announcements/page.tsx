import { connection } from "next/server";
import { Suspense } from "react";
import { AnnouncementManager } from "@/components/admin/announcement-manager";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";
import { listAnnouncementsForAdmin } from "@/server/services/announcement.service";

/**
 * 公告管理数据区。
 * @returns 公告发布表单与列表
 */
async function AnnouncementContent() {
  await connection();
  await requireAdminPage("/admin/announcements");

  const data = await listAnnouncementsForAdmin();

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader
        title="公告"
        description="向全体开发者广播通知，可查看每条公告的已读人数与具体名单"
      />
      <AnnouncementManager items={data.items} totalDevelopers={data.totalDevelopers} />
    </div>
  );
}

/**
 * 公告管理页。
 * @returns 页面内容
 */
export default function AdminAnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-4xl animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-black/[0.06]" />
          <div className="h-72 rounded-[22px] bg-black/[0.05]" />
          <div className="h-64 rounded-[22px] bg-black/[0.05]" />
        </div>
      }
    >
      <AnnouncementContent />
    </Suspense>
  );
}
