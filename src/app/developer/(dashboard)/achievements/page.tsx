import { connection } from "next/server";
import { Suspense } from "react";
import { AchievementWall } from "@/components/developer/achievement-wall";
import { PageHeader } from "@/components/page-header";
import { requireDeveloperPage } from "@/server/http/guards";
import { listAchievementsForDeveloper } from "@/server/services/achievement.service";

/**
 * 开发者成就墙数据区：读取开关状态与成就进度。
 * @returns 成就墙界面
 */
async function AchievementsContent() {
  await connection();
  const session = await requireDeveloperPage("/developer/achievements");
  const data = await listAchievementsForDeveloper(session.sub);

  return (
    <div className="w-full">
      <PageHeader
        title="我的成就"
        description="按累计下载、安装与应用数量解锁，达成后自动提示"
      />
      <AchievementWall enabled={data.enabled} items={data.items} />
    </div>
  );
}

/**
 * 开发者成就页。
 * @returns 页面内容
 */
export default function DeveloperAchievementsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-black/[0.06] dark:bg-white/10" />
          <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-40 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
            ))}
          </div>
        </div>
      }
    >
      <AchievementsContent />
    </Suspense>
  );
}
