import { connection } from "next/server";
import { Suspense } from "react";
import { AnnouncementManager } from "@/components/admin/announcement-manager";
import { RecommendationManager } from "@/components/admin/recommendation-manager";
import { SmartRecommendationManager } from "@/components/admin/smart-recommendation-manager";
import { ConsoleTabs } from "@/components/console/console-tabs";
import { PageHeader } from "@/components/page-header";
import { requireAdminPage } from "@/server/http/guards";
import { listAnnouncementsForAdmin } from "@/server/services/announcement.service";
import {
  getRankingBoard,
  listRecommendationOptions,
} from "@/server/services/recommendation.service";
import { listTideCandidates } from "@/server/services/smart-recommendation.service";

/** 查询参数 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 运营中心页签 */
type OperationsTab = "recommend" | "smart" | "announcement";

/**
 * 读取页签参数，非法值回退到推荐管理。
 * @param params 查询参数
 * @returns 当前页签
 */
async function readTab(params: SearchParams): Promise<OperationsTab> {
  const raw = (await params).tab;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "announcement") return "announcement";
  if (value === "smart") return "smart";
  return "recommend";
}

/**
 * 推荐管理页签：精品推荐、热门榜单、编辑精选并列配置。
 * @returns 推荐位编辑区
 */
async function RecommendPanel() {
  const [lists, options] = await Promise.all([getRankingBoard(), listRecommendationOptions()]);
  const featuredCount = lists.find((list) => list.key === "FEATURED")?.count ?? 6;
  const hotCount = lists.find((list) => list.key === "HOT")?.count ?? 10;
  const editorCount = lists.find((list) => list.key === "EDITOR")?.count ?? 6;

  return (
    <>
      <RecommendationManager
        initialLists={lists.map((list) => ({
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
        <p>· 编辑精选共 {editorCount} 位，供 APP 客户端「编辑精选」栏目读取，可通过 /api/public/rankings?list=EDITOR 获取。</p>
        <p>· 同一榜单内同一应用只能占一个位置，跨榜单可以重复出现。</p>
        <p>· 保存推荐位只写榜单序号，不会改动应用的上传与更新时间，应用管理排序保持不变。</p>
        <p>· 仅公开应用可入榜；私有应用不会出现在 APP 与公开接口中。</p>
      </div>
    </>
  );
}

/**
 * 智能推荐页签：展示潮汐指数候选榜，并支持按算法补位或重排。
 * @returns 智能推荐区
 */
async function SmartPanel() {
  const [lists, candidates] = await Promise.all([
    getRankingBoard(),
    listTideCandidates(12),
  ]);

  return (
    <SmartRecommendationManager
      lists={lists.map((list) => ({
        key: list.key,
        title: list.title,
        count: list.count,
        algorithm: list.algorithm,
        slots: list.slots.map((slot) => ({
          position: slot.position,
          appName: slot.app?.name ?? null,
        })),
      }))}
      candidates={candidates.map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        category: candidate.category,
        pinned: candidate.pinned,
        downloadCount: candidate.downloadCount,
        pv30: candidate.pv30,
        downloads30: candidate.downloads30,
        installs30: candidate.installs30,
        ageDays: candidate.ageDays,
        score: candidate.score,
        breakdown: candidate.breakdown,
      }))}
    />
  );
}

/**
 * 公告管理页签：发布表单与公告列表。
 * @returns 公告管理区
 */
async function AnnouncementPanel() {
  const data = await listAnnouncementsForAdmin();
  return <AnnouncementManager items={data.items} totalDevelopers={data.totalDevelopers} />;
}

/**
 * 运营中心数据区：推荐管理、智能推荐与公告管理共用同一入口，按页签切换。
 * @param props.searchParams 查询参数
 * @returns 运营中心内容
 */
async function OperationsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const tab = await readTab(searchParams);
  await requireAdminPage(
    tab === "announcement"
      ? "/admin/operations?tab=announcement"
      : tab === "smart"
        ? "/admin/operations?tab=smart"
        : "/admin/operations",
  );

  const description =
    tab === "announcement"
      ? "向全体开发者广播通知，可查看每条公告的已读人数与具体名单"
      : tab === "smart"
        ? "潮汐指数综合口碑、热度、增长、新鲜度、置顶与转化，自动生成榜单建议"
        : "精品推荐、热门榜单与编辑精选分别配置，支持人工干预排序，留空位置按算法补齐";

  return (
    <div className="w-full">
      <PageHeader title="运营中心" description={description} />

      <ConsoleTabs
        items={[
          { href: "/admin/operations", label: "推荐管理", active: tab === "recommend" },
          {
            href: "/admin/operations?tab=smart",
            label: "智能推荐",
            active: tab === "smart",
          },
          {
            href: "/admin/operations?tab=announcement",
            label: "公告管理",
            active: tab === "announcement",
          },
        ]}
      />

      {tab === "announcement" ? (
        <AnnouncementPanel />
      ) : tab === "smart" ? (
        <SmartPanel />
      ) : (
        <RecommendPanel />
      )}
    </div>
  );
}

/**
 * 运营中心页。
 * @param props.searchParams 查询参数
 * @returns 页面内容
 */
export default function AdminOperationsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-48 rounded-xl bg-parchment" />
          <div className="h-72 rounded-[18px] bg-parchment" />
          <div className="h-64 rounded-[18px] bg-parchment" />
        </div>
      }
    >
      <OperationsContent searchParams={searchParams} />
    </Suspense>
  );
}
