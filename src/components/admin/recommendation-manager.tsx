"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { errorMessageOf } from "./ui";

/** 榜单视图数据 */
export interface RankingListView {
  key: "FEATURED" | "HOT" | "EDITOR";
  title: string;
  description: string;
  count: number;
  algorithm: string;
  slots: Array<{ position: number; app: { id: string; name: string } | null }>;
}

/** 应用选项视图数据 */
export interface RecommendationOptionView {
  id: string;
  name: string;
  pinned: boolean;
}

/**
 * 三榜推荐位管理：精品推荐、热门榜单、编辑精选分别配置，互不影响。
 * 每个榜单可手动指定顺序，留空的位置由服务端按算法补齐。
 * @param props.initialLists 三个榜单的当前槽位
 * @param props.options 可选应用
 * @returns 榜单编辑表单
 */
export function RecommendationManager({
  initialLists,
  options,
}: {
  initialLists: RankingListView[];
  options: RecommendationOptionView[];
}) {
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      initialLists.map((list) => [list.key, list.slots.map((slot) => slot.app?.id ?? "")]),
    ),
  );
  const [savingKey, setSavingKey] = useState<string>("");

  /**
   * 更新某个榜单指定位置的选中的应用。
   * @param key 榜单键
   * @param index 位置下标
   * @param appId 应用 ID，空字符串表示留空
   * @returns 无
   */
  function updateSlot(key: string, index: number, appId: string): void {
    setValues((current) => ({
      ...current,
      [key]: (current[key] ?? []).map((value, position) => (position === index ? appId : value)),
    }));
  }

  /**
   * 保存单个榜单。
   * @param list 榜单
   * @returns 无
   */
  async function handleSave(list: RankingListView): Promise<void> {
    setSavingKey(list.key);
    try {
      const response = await fetch("/api/admin/recommendations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          list: list.key,
          appIds: (values[list.key] ?? []).map((value) => value || null),
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, `保存${list.title}失败`));
        return;
      }
      toast.success(`${list.title}已保存，留空位置将按算法补齐`);
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSavingKey("");
    }
  }

  return (
    <div className="space-y-4">
      {initialLists.map((list) => {
        const listValues = values[list.key] ?? [];
        const saving = savingKey === list.key;

        return (
          <section key={list.key} className="surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold">{list.title}</h2>
                <p className="mt-1 text-[12px] leading-5 text-ink-muted">
                  {list.description} · 共 {list.count} 个位置
                </p>
              </div>
              <span className="chip shrink-0">{list.algorithm}</span>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {Array.from({ length: list.count }, (_, index) => {
                const value = listValues[index] ?? "";
                return (
                  <div key={index} className="flex items-center gap-2">
                    <span className="w-12 shrink-0 text-[12px] tabular-nums text-ink-muted">
                      {index + 1} 位
                    </span>
                    <Select
                      value={value}
                      onChange={(next) => updateSlot(list.key, index, next)}
                      ariaLabel={`${list.title}第 ${index + 1} 位`}
                      className="min-w-0 flex-1"
                      options={[
                        { value: "", label: "留空（按算法自动补齐）" },
                        ...options.map((option) => ({
                          value: option.id,
                          label: `${option.name}${option.pinned ? "（置顶）" : ""}`,
                          disabled: listValues.some(
                            (selected, slotIndex) => slotIndex !== index && selected === option.id,
                          ),
                        })),
                      ]}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <p className="text-[11px] text-ink-muted">保存后不影响应用管理里的上传与更新时间排序。</p>
              <button
                type="button"
                onClick={() => void handleSave(list)}
                disabled={saving}
                className="btn-primary btn-sm ml-auto"
              >
                {saving ? "保存中…" : `保存${list.title}`}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
