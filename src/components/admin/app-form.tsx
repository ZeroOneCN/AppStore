"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HelpTip } from "./help-tip";
import type { AdminAppData } from "./types";
import { useConfirm } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { generateSlug } from "@/lib/slug";
import { errorMessageOf, inputClass, labelClass } from "./ui";

/** 表单内部状态 */
interface FormState {
  slug: string;
  name: string;
  summary: string;
  description: string;
  type: string;
  category: string;
  tags: string;
  webUrl: string;
  packageName: string;
  visibility: "PUBLIC" | "PRIVATE";
  pinned: boolean;
  developerId: string;
}

/**
 * 应用编辑表单（新建时仅创建基础信息，上传安装包请使用三步向导）。
 * @param props.mode 表单模式
 * @param props.app 编辑模式下的初始数据
 * @param props.categories 已有分类，用于输入候选项
 * @param props.tagOptions 已有标签，用于一键补充
 * @param props.apiBase 应用接口前缀，默认管理员接口
 * @param props.afterCreateBase 创建成功后跳转的应用详情路径前缀
 * @param props.showAdminFields 是否展示置顶与归属开发者等管理员字段（可见性对开发者开放）
 * @param props.developerOptions 可指派开发者与当前归属应用列表
 * @param props.sections 可选分区，用于动态展示类型
 * @returns 表单界面
 */
export function AppForm({
  mode,
  app,
  categories = [],
  tagOptions = [],
  apiBase = "/api/admin/apps",
  afterCreateBase = "/admin/apps",
  showAdminFields = true,
  developerOptions = [],
  sections = [],
}: {
  mode: "create" | "edit";
  app?: AdminAppData;
  categories?: string[];
  tagOptions?: string[];
  apiBase?: string;
  afterCreateBase?: string;
  showAdminFields?: boolean;
  developerOptions?: { id: string; username: string; displayName: string }[];
  sections?: { key: string; name: string; mode: "RELEASE" | "WEB" }[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [form, setForm] = useState<FormState>({
    slug: app?.slug ?? "",
    name: app?.name ?? "",
    summary: app?.summary ?? "",
    description: app?.description ?? "",
    type: app?.type ?? sections[0]?.key ?? "ANDROID",
    category: app?.category ?? "",
    tags: (app?.tags ?? []).join(", "),
    webUrl: app?.webUrl ?? "",
    packageName: app?.packageName ?? "",
    visibility: app?.visibility ?? "PUBLIC",
    pinned: app?.pinned ?? false,
    developerId: app?.developerId ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // 新建时访问标识默认跟随名称自动生成，手动修改后不再覆盖
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  /** 当前分区的分发方式，决定填写包名还是访问链接 */
  const activeSection = sections.find((section) => section.key === form.type);
  const isRelease = (activeSection?.mode ?? "RELEASE") === "RELEASE";

  /**
   * 更新单个表单字段。
   * @param key 字段名
   * @param value 新值
   * @returns 无
   */
  function update<K extends keyof FormState>(key: K, value: FormState[K]): void {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /**
   * 更新应用名称；访问标识未被手动修改时同步自动生成。
   * @param value 应用名称
   * @returns 无
   */
  function updateName(value: string): void {
    setForm((prev) => ({
      ...prev,
      name: value,
      slug: slugTouched ? prev.slug : generateSlug(value),
    }));
  }

  /** 当前已填写的标签列表 */
  const currentTags = form.tags
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean);

  /**
   * 追加一个已有标签。
   * @param tag 标签文本
   * @returns 无
   */
  function appendTag(tag: string): void {
    if (currentTags.includes(tag) || currentTags.length >= 10) return;
    update("tags", [...currentTags, tag].join(", "));
  }

  /**
   * 按当前名称重新生成访问标识。
   * @returns 无
   */
  function regenerateSlug(): void {
    setSlugTouched(false);
    setForm((prev) => ({ ...prev, slug: generateSlug(prev.name) }));
  }

  /**
   * 提交表单：新建后跳转详情页，编辑后刷新服务端数据。
   * @param event 表单提交事件
   * @returns 无
   */
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);

    const payload: Record<string, unknown> = {
      slug: form.slug.trim() || generateSlug(form.name),
      name: form.name.trim(),
      summary: form.summary.trim(),
      description: form.description,
      type: form.type,
      category: form.category.trim(),
      tags: form.tags
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      webUrl: isRelease ? null : form.webUrl.trim() || null,
      packageName: isRelease ? form.packageName.trim() || null : null,
    };
    if (showAdminFields) {
      payload.pinned = form.pinned;
      payload.developerId = form.developerId || null;
      // 归属变更会影响开发者门户的可见范围，提交前二次确认
      if (mode === "edit" && form.developerId !== (app?.developerId ?? "")) {
        const target = developerOptions.find((developer) => developer.id === form.developerId);
        const label = target
          ? target.displayName
            ? `${target.displayName}（${target.username}）`
            : target.username
          : "管理员直接管理";
        const confirmed = await confirm({
          title: "转移应用归属",
          description: `确认将「${form.name || "该应用"}」转移给「${label}」？转移后原归属者将失去管理权限。`,
          confirmText: "确认转移",
        });
        if (!confirmed) return;
      }
    }
    // 可见性由开发者自行决定，管理员与开发者都可提交
    payload.visibility = form.visibility;

    try {
      const response = await fetch(mode === "create" ? apiBase : `${apiBase}/${app?.id}`, {
        method: mode === "create" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = { ok: response.ok, data: await response.json().catch(() => null) };

      if (!result.ok) {
        setError(errorMessageOf(result.data, "保存失败，请检查填写内容"));
        return;
      }

      if (mode === "create") {
        const created =
          result.data && typeof result.data === "object"
            ? (result.data as {
                id?: unknown;
                release?: { versionName?: string; versionCode?: number };
              })
            : null;
        const id = created?.id ? String(created.id) : "";
        // 带上创建标记与首个版本号，详情页据此展示创建成功提示
        const params = new URLSearchParams({ created: "1" });
        const versionName = created?.release?.versionName;
        const versionCode = created?.release?.versionCode;
        if (versionName) {
          params.set("version", versionCode ? `${versionName}（${versionCode}）` : versionName);
        }
        router.push(id ? `${afterCreateBase}/${id}?${params.toString()}` : afterCreateBase);
        return;
      }

      setNotice("已保存");
      router.refresh();
    } catch {
      setError("网络异常，请检查连接后重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <section className="surface p-5">
        <h2 className="mb-4 text-sm font-semibold">基本信息</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className={labelClass}>
              应用名称
            </label>
            <input
              id="name"
              required
              maxLength={60}
              value={form.name}
              onChange={(event) => updateName(event.target.value)}
              className={inputClass}
              placeholder="例如：应用仓库"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="slug" className="flex items-center gap-1.5 text-sm font-medium">
                访问标识
                <HelpTip text="根据应用名称自动生成，可手动修改；仅支持 2-48 位小写字母、数字与连字符，重名时会自动追加序号。" />
              </label>
              <button
                type="button"
                onClick={regenerateSlug}
                className="btn-ghost btn-xs shrink-0"
              >
                重新生成
              </button>
            </div>
            <input
              id="slug"
              required
              maxLength={48}
              value={form.slug}
              onChange={(event) => {
                setSlugTouched(true);
                update("slug", event.target.value);
              }}
              className={inputClass}
              placeholder="输入名称后自动生成"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="summary" className={labelClass}>
              一句话简介
            </label>
            <input
              id="summary"
              required
              maxLength={120}
              value={form.summary}
              onChange={(event) => update("summary", event.target.value)}
              className={inputClass}
              placeholder="展示在应用卡片上，不超过 120 字"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="description" className={labelClass}>
              详细介绍
            </label>
            <textarea
              id="description"
              rows={5}
              maxLength={5000}
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              className={inputClass}
              placeholder="支持换行，展示在详情页"
            />
          </div>

          <div>
            <label htmlFor="category" className={labelClass}>
              分类
            </label>
            <input
              id="category"
              required
              maxLength={30}
              list="category-options"
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
              className={inputClass}
              placeholder="例如：工具"
            />
            <datalist id="category-options">
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="tags" className={labelClass}>
              标签
              <HelpTip text="用于前台标签筛选，可用中文或英文逗号分隔，最多 10 个。" />
            </label>
            <input
              id="tags"
              value={form.tags}
              onChange={(event) => update("tags", event.target.value)}
              className={inputClass}
              placeholder="例如：离线, 本地存储"
            />
            {tagOptions.filter((tag) => !currentTags.includes(tag)).length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tagOptions
                  .filter((tag) => !currentTags.includes(tag))
                  .slice(0, 8)
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => appendTag(tag)}
                      className="rounded-full border border-hairline px-2 py-0.5 text-[11px] text-ink-muted transition hover:border-brand/40 hover:text-brand"
                    >
                      + {tag}
                    </button>
                  ))}
              </div>
            ) : null}
          </div>

          {showAdminFields ? null : (
            <div className="sm:col-span-2">
              <label htmlFor="visibility" className={labelClass}>
                可见性
                <HelpTip text="公开应用会展示在应用广场；私有应用仅自己与管理员可见，图标与截图也需要登录后访问。" />
              </label>
              <Select
                id="visibility"
                value={form.visibility}
                onChange={(next) => update("visibility", next as FormState["visibility"])}
                options={[
                  { value: "PUBLIC", label: "公开（展示在应用广场）" },
                  { value: "PRIVATE", label: "私有（仅自己与管理员可见）" },
                ]}
              />
            </div>
          )}
        </div>
      </section>

      <section className="surface p-5">
        <h2 className="mb-4 flex items-center gap-1.5 text-sm font-semibold">
          类型与链接
          <HelpTip text="安装包应用需要上传安装包后才能下载；网页作品只保存访问链接与截图。" />
        </h2>

        <div className="mb-4 flex flex-wrap gap-2">
          {sections.map((section) => (
            <button
              key={section.key}
              type="button"
              onClick={() => update("type", section.key)}
              className={`inline-flex min-h-9 items-center justify-center rounded-full border px-4 text-[13px] leading-none transition ${
                form.type === section.key
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-hairline bg-white text-ink hover:bg-parchment"
              }`}
            >
              {section.name}
            </button>
          ))}
        </div>

        {isRelease ? (
          <div className="grid gap-4">
            <div>
              <label htmlFor="packageName" className={labelClass}>
                Android 包名
                <HelpTip text="必须与 APK 内的包名完全一致，用于上传校验与更新检测；上传安装包会由系统自动解析。" />
              </label>
              <input
                id="packageName"
                required
                maxLength={128}
                value={form.packageName}
                onChange={(event) => update("packageName", event.target.value)}
                className={inputClass}
                placeholder="例如：com.example.myapp"
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="webUrl" className={labelClass}>
              访问链接
              <HelpTip text="网页作品的跳转地址，必须是完整的 http:// 或 https:// 链接。" />
            </label>
            <input
              id="webUrl"
              required
              type="url"
              maxLength={500}
              value={form.webUrl}
              onChange={(event) => update("webUrl", event.target.value)}
              className={inputClass}
              placeholder="https://example.com"
            />
          </div>
        )}
      </section>

      {showAdminFields ? (
        <section className="surface p-5">
          <h2 className="mb-4 text-sm font-semibold">展示设置</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="visibility" className={labelClass}>
                可见性
                <HelpTip text="私有应用不会出现在公开应用墙，图标与截图也需要登录才能访问。" />
              </label>
              <Select
                id="visibility"
                value={form.visibility}
                onChange={(next) => update("visibility", next as FormState["visibility"])}
                options={[
                  { value: "PUBLIC", label: "公开" },
                  { value: "PRIVATE", label: "私有（仅管理员与开发者可见）" },
                ]}
              />
            </div>

            <div>
              <label htmlFor="developerId" className={labelClass}>
                归属开发者
                <HelpTip text="指派后该开发者可在开发者门户管理此应用及其版本；留空表示由管理员直接管理。" />
              </label>
              <Select
                id="developerId"
                value={form.developerId}
                onChange={(next) => update("developerId", next)}
                options={[
                  { value: "", label: "未指派（管理员管理）" },
                  ...developerOptions.map((developer) => ({
                    value: developer.id,
                    label: developer.displayName
                      ? `${developer.displayName}（${developer.username}）`
                      : developer.username,
                  })),
                ]}
              />
            </div>

            <label className="flex items-center gap-2.5 self-end rounded-[11px] border border-hairline px-3.5 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={form.pinned}
                onChange={(event) => update("pinned", event.target.checked)}
                className="check-apple"
              />
              置顶展示
              <HelpTip text="置顶应用会在应用墙与后台列表顶部优先展示。" />
            </label>
          </div>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-[11px] bg-[#fdf2f1] px-3 py-2 text-[13px] text-[#c0392b]">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-[11px] bg-brand-soft px-3 py-2 text-[13px] text-brand">
          {notice}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? "保存中…" : mode === "create" ? "创建应用" : "保存修改"}
        </button>
        {mode === "create" ? (
          <span className="text-xs text-ink-muted">
            创建后可在详情页通过三步向导上传并发布版本
          </span>
        ) : null}
      </div>
    </form>
  );
}
