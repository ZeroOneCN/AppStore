import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { RecommendationManager } from "@/components/admin/recommendation-manager";
import { requireAdminPage } from "@/server/http/guards";
import {
  getRecommendationSlots,
  listRecommendationOptions,
} from "@/server/services/recommendation.service";

/**
 * 推荐位配置数据区。
 * @returns 推荐位编辑表单
 */
async function RecommendationContent() {
  await connection();
  await requireAdminPage("/admin/recommendations");

  const [slots, options] = await Promise.all([
    getRecommendationSlots(),
    listRecommendationOptions(),
  ]);

  return (
    <div className="w-full">
      <PageHeader
        title="推荐位管理"
        description="控制 APP 首页焦点轮播的应用与顺序，仅管理员可设置"
      />

      <section className="surface p-5">
        <RecommendationManager
          initialSlots={slots}
          options={options.map((option) => ({
            id: option.id,
            name: option.name,
            pinned: option.pinned,
          }))}
        />
      </section>

      <div className="mt-4 space-y-1 text-[11px] leading-5 text-neutral-400">
        <p>· 推荐位按 1-4 的顺序对应 APP 首页轮播卡片，留空的位置会自动按置顶与下载量补齐。</p>
        <p>· 仅公开应用可加入推荐位；私有应用不会出现在 APP 与公开接口中。</p>
        <p>· 保存后 APP 端下拉刷新或重新进入首页即可看到新顺序，无需更新客户端。</p>
        <p>· 开发者后台不提供该设置，避免开发者自行抢占推荐位。</p>
      </div>
    </div>
  );
}

/**
 * 后台推荐位管理页。
 * @returns 页面内容
 */
export default function AdminRecommendationsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-48 rounded-xl bg-black/[0.06] dark:bg-white/10" />
          <div className="h-72 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07]" />
        </div>
      }
    >
      <RecommendationContent />
    </Suspense>
  );
}
