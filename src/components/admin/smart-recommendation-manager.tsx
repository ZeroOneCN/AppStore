"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/feedback";
import { TIDE_WEIGHTS } from "@/lib/recommendation-weights";
import { errorMessageOf } from "./ui";

/** 榜单视图数据 */
interface SmartList {
  key: "FEATURED" | "HOT" | "EDITOR";
  title: string;
  count: number;
  algorithm: string;
  slots: Array<{ position: number; appName: string | null }>;
}

/** 候选应用视图数据 */
interface SmartCandidateView {
  id: string;
  name: string;
  category: string;
  pinned: boolean;
  downloadCount: number;
  pv30: number;
  downloads30: number;
  installs30: number;
  ageDays: number;
  score: number;
  breakdown: {
    popularity: number;
    heat: number;
    momentum: number;
    freshness: number;
    pinned: number;
    conversion: number;
  };
}

/** 维度展示顺序与名称 */
const DIMENSIONS: Array<{ key: keyof SmartCandidateView["breakdown"]; label: string }> = [
  { key: "popularity", label: "口碑" },
  { key: "heat", label: "热度" },
  { key: "momentum", label: "动能" },
  { key: "freshness", label: "新鲜" },
  { key: "pinned", label: "置顶" },
  { key: "conversion", label: "转化" },
];

/**
 * 智能推荐管理：展示潮汐指数候选榜，支持按算法补齐空位或整榜重排。
 * 所有分数来自站内下载与访问数据，不调用外部服务。
 * @param props.lists 三个榜单的当前状态
 * @param props.candidates 潮汐指数候选应用
 * @returns 智能推荐面板
 */
export function SmartRecommendationManager({
  lists,
  candidates,
}: {
  lists: SmartList[];
  candidates: SmartCandidateView[];
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState("");

  /**
   * 调用智能排榜接口并刷新页面数据。
   * @param list 榜单键
   * @param mode fill 补齐空位 / replace 整榜重排
   * @returns 无
   */
  async function run(list: SmartList, mode: "fill" | "replace"): Promise<void> {
    if (pending) return;
    setPending(`${list.key}:${mode}`);
    try {
      const response = await fetch("/api/admin/recommendations/smart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ list: list.key, mode }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(payload, `智能${mode === "fill" ? "补位" : "重排"}失败`));
        return;
      }
      toast.success(
        mode === "fill"
          ? `${list.title}已按潮汐指数补齐空位`
          : `${list.title}已按潮汐指数重新排序`,
      );
      router.refresh();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setPending("");
    }
  }

  return (
    <div className="space-y-4">
      <section className="surface p-5">
        <h2 className="text-[15px] font-semibold">潮汐指数 TideScore</h2>
        <p className="mt-1 text-[12px] leading-5 text-ink-muted">
          平台自研评分：把长期口碑、近期热度、增长动能、内容新鲜度、运营置顶与下载转化合成 0-100 分，
          排榜时同一分类最多占 2 席，避免同类应用霸榜。分数全部由站内真实数据实时计算。
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          {DIMENSIONS.map((dimension) => (
            <span key={dimension.key} className="chip">
              {dimension.label} {TIDE_WEIGHTS[dimension.key]} 分
            </span>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        {lists.map((list) => {
          const emptyCount = list.slots.filter((slot) => !slot.appName).length;
          const filling = pending === `${list.key}:fill`;
          const replacing = pending === `${list.key}:replace`;
          return (
            <section key={list.key} className="surface p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold">{list.title}</h3>
                  <p className="mt-1 text-[11px] leading-5 text-ink-muted">{list.algorithm}</p>
                </div>
                <span className="chip shrink-0 tabular-nums">
                  空 {emptyCount}/{list.count}
                </span>
              </div>

              <ol className="mt-3 space-y-1 text-[12px]">
                {list.slots.map((slot) => (
                  <li key={slot.position} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-[11px] tabular-nums text-ink-muted">
                      {slot.position}
                    </span>
                    <span className={slot.appName ? "truncate" : "truncate text-ink-muted"}>
                      {slot.appName ?? "留空，由算法补齐"}
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-3">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={Boolean(pending) || emptyCount === 0}
                  onClick={() => void run(list, "fill")}
                >
                  {filling ? "补齐中…" : "智能补位"}
                </button>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={Boolean(pending)}
                  onClick={() => void run(list, "replace")}
                >
                  {replacing ? "重排中…" : "整榜重排"}
                </button>
              </div>
            </section>
          );
        })}
      </div>

      <section className="surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">候选榜（前 12 名）</h2>
          <span className="text-[11px] text-ink-muted">近 30 天数据参与评分</span>
        </div>

        {candidates.length === 0 ? (
          <p className="mt-4 rounded-[11px] border border-dashed border-hairline px-4 py-6 text-center text-[12px] text-ink-muted">
            还没有公开应用，暂无可推荐内容。
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-[12px]">
              <thead>
                <tr className="text-left text-[11px] text-ink-muted">
                  <th className="pb-2 font-normal">#</th>
                  <th className="pb-2 font-normal">应用</th>
                  <th className="pb-2 font-normal">分类</th>
                  <th className="pb-2 font-normal">近 30 天</th>
                  <th className="pb-2 font-normal">维度得分</th>
                  <th className="pb-2 text-right font-normal">潮汐指数</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((candidate, index) => (
                  <tr key={candidate.id} className="border-t border-hairline">
                    <td className="py-2 pr-2 tabular-nums text-ink-muted">{index + 1}</td>
                    <td className="py-2 pr-2">
                      <span className="font-medium">{candidate.name}</span>
                      {candidate.pinned ? (
                        <span className="ml-2 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand">
                          置顶
                        </span>
                      ) : null}
                      <span className="ml-2 text-[10px] text-ink-muted">{candidate.ageDays} 天</span>
                    </td>
                    <td className="py-2 pr-2 text-ink-muted">{candidate.category}</td>
                    <td className="py-2 pr-2 text-ink-muted tabular-nums">
                      {candidate.downloads30} 下载 · {candidate.installs30} 安装 · {candidate.pv30} 浏览
                    </td>
                    <td className="py-2 pr-2">
                      <div className="flex flex-wrap gap-1">
                        {DIMENSIONS.map((dimension) => (
                          <span
                            key={dimension.key}
                            title={`${dimension.label} ${(candidate.breakdown[dimension.key] * TIDE_WEIGHTS[dimension.key]).toFixed(1)} 分`}
                            className="rounded bg-parchment px-1.5 py-0.5 text-[10px] text-ink-muted tabular-nums"
                          >
                            {dimension.label}
                            {(candidate.breakdown[dimension.key] * TIDE_WEIGHTS[dimension.key]).toFixed(1)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 text-right">
                      <span className="text-[14px] font-semibold tabular-nums text-brand">
                        {candidate.score.toFixed(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
