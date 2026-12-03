"use client";

import { useState } from "react";

/**
 * 文件选择器：隐藏原生 file input，用胶囊按钮与文件名文案保持全站控件风格一致。
 * @param props.id 输入框 id，需与外部 label 的 htmlFor 对应
 * @param props.accept 可选文件类型
 * @param props.onSelect 选择文件后的回调
 * @param props.hint 未选择文件时的提示文案
 * @returns 文件选择控件
 */
export function FilePicker({
  id,
  accept,
  onSelect,
  hint = "未选择文件",
}: {
  id: string;
  accept?: string;
  onSelect: (file: File | null) => void;
  hint?: string;
}) {
  const [fileName, setFileName] = useState("");

  return (
    <div className="flex items-center gap-3 rounded-[11px] border border-hairline bg-white px-2 py-1.5">
      <label htmlFor={id} className="btn-secondary btn-sm cursor-pointer">
        选择文件
      </label>
      <span className={`min-w-0 flex-1 truncate text-[12px] ${fileName ? "text-ink" : "text-ink-muted"}`}>
        {fileName || hint}
      </span>
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          setFileName(file?.name ?? "");
          onSelect(file);
        }}
      />
    </div>
  );
}
