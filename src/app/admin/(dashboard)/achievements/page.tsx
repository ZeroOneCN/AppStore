import { connection } from "next/server";
import { Suspense } from "react";
import { AchievementManager } from "@/components/admin/achievement-manager";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";
import { listAchievementsForAdmin } from "@/server/services/achievement.service";
import { listDevelopers } from "@/server/services/developer.service";
import { getSiteSettings } from "@/server/services/settings.service";

/**
 * 成就管理数据区：读取成就列表、总开关与开发者候选。
 * @returns 成就管理界面
 */
async function AchievementsContent() {
  await connection();
  await requireAdminPage("/admin/achievements");

  const [items, settings, developers] = await Promise.all([
    listAchievementsForAdmin(),
    getSiteSettings(),
    listDevelopers(),
  ]);

  return (
    <div className="w-full">
      <PageHeader
        title="成就管理"
        description="配置开发者成就的指标与阈值，查看解锁情况并手动发放"
      />
      <AchievementManager
        items={items}
        enabled={settings.achievementEnabled}
        developers={developers.map((developer) => ({
          id: developer.id,
          username: developer.username,
          displayName: developer.displayName,
          status: developer.status,
        }))}
      />
    </div>
  );
}

/**
 * 成就管理页。
 * @returns 页面内容
 */
export default function AdminAchievementsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-black/[0.06] dark:bg-white/10" />
          <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
          <div className="h-64 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
        </div>
      }
    >
      <AchievementsContent />
    </Suspense>
  );
}
