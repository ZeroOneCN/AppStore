"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/feedback";
import { errorMessageOf, inputClass, labelClass, primaryButtonClass } from "./ui";

/** 推荐位视图数据 */
export interface RecommendationSlotView {
  position: number;
  app: { id: string; slug: string; name: string } | null;
}

/** 应用选项视图数据 */
export interface RecommendationOptionView {
  id: string;
  name: string;
  pinned: boolean;
}

/**
 * APP 首页推荐位管理：四个位置分别选择应用，保存后整体替换。
 * @param props.initialSlots 当前推荐位
 * @param props.options 可选应用
 * @returns 推荐位编辑表单
 */
export function RecommendationManager({
  initialSlots,
  options,
}: {
  initialSlots: RecommendationSlotView[];
  options: RecommendationOptionView[];
}) {
  const toast = useToast();
  const [values, setValues] = useState<string[]>(
    initialSlots.map((slot) => slot.app?.id ?? ""),
  );
  const [saving, setSaving] = useState(false);

  /**
   * 更新指定推荐位的应用选择。
   * @param index 位置下标
   * @param appId 应用 ID，空字符串表示留空
   * @returns 无
   */
  function updateSlot(index: number, appId: string): void {
    setValues((current) => current.map((value, position) => (position === index ? appId : value)));
  }

  /**
   * 保存推荐位配置。
   * @returns 无
   */
  async function handleSave(): Promise<void> {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/recommendations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appIds: values.map((value) => value || null) }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(errorMessageOf(data, "保存推荐位失败"));
        return;
      }
      toast.success("推荐位已保存，APP 首页刷新后生效");
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {values.map((value, index) => (
        <div key={index} className="grid gap-2 sm:grid-cols-[96px_1fr] sm:items-center">
          <span className={labelClass}>
            推荐位 {index + 1}
          </span>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={value}
              onChange={(event) => updateSlot(index, event.target.value)}
              className={`${inputClass} sm:max-w-md`}
            >
              <option value="">未设置（按置顶与下载量自动补齐）</option>
              {options.map((option) => (
                <option
                  key={option.id}
                  value={option.id}
                  disabled={values.some((selected, position) => selected === option.id && position !== index)}
                >
                  {option.name}
                  {option.pinned ? "（置顶）" : ""}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-neutral-400">
              {index === 0 ? "轮播第 1 张" : `轮播第 ${index + 1} 张`}
            </span>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="button" onClick={handleSave} disabled={saving} className={primaryButtonClass}>
          {saving ? "保存中…" : "保存推荐位"}
        </button>
        <p className="text-[11px] text-neutral-400">仅管理员可设置，开发者端不可见。</p>
      </div>
    </div>
  );
}
