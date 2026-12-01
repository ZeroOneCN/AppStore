import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { RecommendationManager } from "@/components/admin/recommendation-manager";
import { requireAdminPage } from "@/server/http/guards";
import {
  getRankingBoard,
  listRecommendationOptions,
} from "@/server/services/recommendation.service";

/**
 * 推荐位配置数据区：精品推荐、热门榜单、编辑精选三榜并列。
 * @returns 榜单编辑表单
 */
async function RecommendationContent() {
  await connection();
  await requireAdminPage("/admin/recommendations");

  const [lists, options] = await Promise.all([getRankingBoard(), listRecommendationOptions()]);
  // 编辑精选仅用于客户端 App，Web 不展示也不在后台提供配置入口
  const webLists = lists.filter((list) => list.key !== "EDITOR");
  const featuredCount = webLists.find((list) => list.key === "FEATURED")?.count ?? 6;
  const hotCount = webLists.find((list) => list.key === "HOT")?.count ?? 10;

  return (
    <div className="w-full">
      <PageHeader
        title="推荐位管理"
        description="精品推荐与热门榜单分别配置，支持人工干预排序，留空位置按算法补齐"
      />

      <RecommendationManager
        initialLists={webLists.map((list) => ({
          key: list.key,
          title: list.title,
          description: list.description,
          count: list.count,
          algorithm: list.algorithm,
          slots: list.slots.map((slot) => ({
            position: slot.position,
            app: slot.app ? { id: slot.app.id, name: slot.app.name } : null,
          })),
        }))}
        options={options.map((option) => ({
          id: option.id,
          name: option.name,
          pinned: option.pinned,
        }))}
      />

      <div className="mt-4 space-y-1 text-[11px] leading-5 text-ink-muted">
        <p>· 精品推荐对应 APP 首页轮播，共 {featuredCount} 位；热门榜单共 {hotCount} 位，按下载量兜底。</p>
        <p>· 同一榜单内同一应用只能占一个位置，跨榜单可以重复出现。</p>
        <p>· 保存推荐位只写榜单序号，不会改动应用的上传与更新时间，应用管理排序保持不变。</p>
        <p>· 仅公开应用可入榜；私有应用不会出现在 APP 与公开接口中。</p>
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
          <div className="h-10 w-48 rounded-xl bg-parchment" />
          <div className="h-72 rounded-[18px] bg-parchment" />
          <div className="h-72 rounded-[18px] bg-parchment" />
        </div>
      }
    >
      <RecommendationContent />
    </Suspense>
  );
}
