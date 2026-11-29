import { prisma } from "../db";
import {
  DEFAULT_SECTIONS,
  SECTION_ARTIFACTS,
  type SectionArtifact,
  type SectionMode,
} from "../infra/constants";
import { AppError } from "../infra/errors";

/** 后台展示的分区信息 */
export interface AppSectionDto {
  id: string;
  key: string;
  name: string;
  mode: SectionMode;
  artifact: SectionArtifact;
  enabled: boolean;
  sortOrder: number;
  /** 归属该分区的应用数量，用于判断能否删除 */
  appCount: number;
}

/** 轻量分区信息，用于应用卡片与表单 */
export interface AppSectionInfo {
  key: string;
  name: string;
  mode: SectionMode;
}

/** 分区标识格式：大写字母开头，2-24 位大写字母、数字或下划线 */
const SECTION_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,23}$/;

/** 默认分区是否已初始化，避免每次请求都查询数量 */
let defaultsReady = false;

/** 分区列表缓存有效期（毫秒），避免前台每次请求都执行两次查询 */
const SECTION_CACHE_TTL = 30_000;

/** 分区列表短缓存 */
let sectionCache: { data: AppSectionDto[]; expiresAt: number } | null = null;

/**
 * 清空分区短缓存，分区或应用数量发生变化后调用。
 * @returns 无
 */
export function invalidateSectionCache(): void {
  sectionCache = null;
}

/**
 * 将数据库中的模式字符串收敛为合法值。
 * @param value 数据库存储值
 * @returns 分区模式
 */
function toMode(value: string): SectionMode {
  return value === "WEB" ? "WEB" : "RELEASE";
}

/**
 * 将数据库中的安装包类型收敛为合法值。
 * @param value 数据库存储值
 * @returns 安装包类型
 */
function toArtifact(value: string): SectionArtifact {
  return (SECTION_ARTIFACTS as readonly string[]).includes(value)
    ? (value as SectionArtifact)
    : "APK";
}

/**
 * 首个请求时写入默认分区（Android 与网页作品）。
 * 说明：全新环境与测试库可能没有迁移种子数据，这里做幂等兜底。
 * @returns 无
 */
async function ensureDefaultSections(): Promise<void> {
  if (defaultsReady) return;
  const count = await prisma.appSection.count();
  if (count === 0) {
    for (const section of DEFAULT_SECTIONS) {
      await prisma.appSection.upsert({
        where: { key: section.key },
        update: {},
        create: {
          key: section.key,
          name: section.name,
          mode: section.mode,
          artifact: section.artifact,
          sortOrder: section.sortOrder,
        },
      });
    }
  }
  defaultsReady = true;
}

/**
 * 查询全部分区（含停用），附带各分区应用数量。
 * 结果缓存 30 秒；分区或应用发生变更时通过 invalidateSectionCache 主动失效。
 * @returns 按排序值升序的分区列表
 */
export async function listSections(): Promise<AppSectionDto[]> {
  if (sectionCache && sectionCache.expiresAt > Date.now()) {
    return sectionCache.data;
  }
  await ensureDefaultSections();
  const [rows, counts] = await Promise.all([
    prisma.appSection.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.app.groupBy({ by: ["type"], _count: { _all: true } }),
  ]);
  const countMap = new Map(counts.map((item) => [item.type, item._count._all]));
  const data = rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    mode: toMode(row.mode),
    artifact: toArtifact(row.artifact),
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    appCount: countMap.get(row.key) ?? 0,
  }));
  sectionCache = { data, expiresAt: Date.now() + SECTION_CACHE_TTL };
  return data;
}

/**
 * 查询已启用分区，供前台筛选与新建应用使用。
 * @returns 已启用分区列表
 */
export async function listEnabledSections(): Promise<AppSectionDto[]> {
  const sections = await listSections();
  return sections.filter((section) => section.enabled);
}

/**
 * 将分区列表转换为 key → 信息 的映射，便于渲染应用卡片。
 * @param sections 分区列表
 * @returns 分区信息映射
 */
export function toSectionMap(sections: AppSectionDto[]): Map<string, AppSectionInfo> {
  return new Map(
    sections.map((section) => [section.key, { key: section.key, name: section.name, mode: section.mode }]),
  );
}

/**
 * 查询全部分区的 key → 信息映射。
 * @returns 分区信息映射
 */
export async function getSectionMap(): Promise<Map<string, AppSectionInfo>> {
  return toSectionMap(await listSections());
}

/**
 * 按 key 查询分区（不区分是否启用）。
 * @param key 分区标识
 * @returns 分区信息，不存在时为 null
 */
export async function getSectionByKey(
  key: string,
): Promise<{
  id: string;
  key: string;
  name: string;
  mode: SectionMode;
  artifact: SectionArtifact;
  enabled: boolean;
} | null> {
  await ensureDefaultSections();
  const row = await prisma.appSection.findUnique({ where: { key } });
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    mode: toMode(row.mode),
    artifact: toArtifact(row.artifact),
    enabled: row.enabled,
  };
}

/**
 * 校验分区存在且已启用，用于新建应用。
 * @param key 分区标识
 * @returns 分区信息
 * @throws AppError 分区不存在或已停用时抛出 VALIDATION_FAILED
 */
export async function requireEnabledSection(key: string): Promise<AppSectionInfo> {
  const section = await getSectionByKey(key);
  if (!section || !section.enabled) {
    throw new AppError("VALIDATION_FAILED", "所选分区不存在或已停用");
  }
  if (section.artifact !== "APK" && section.artifact !== "NONE") {
    throw new AppError(
      "VALIDATION_FAILED",
      "该分区暂不支持创建应用，请等待对应平台的安装包解析支持",
    );
  }
  return { key: section.key, name: section.name, mode: section.mode };
}

/**
 * 判断分区是否支持当前 APK 安装包流程。
 * 未知分区按非网页处理，避免历史数据被误判。
 * @param key 分区标识
 * @returns 是否为 APK 安装包分区
 */
export async function isApkSection(key: string): Promise<boolean> {
  const section = await getSectionByKey(key);
  if (!section) return key !== "WEB";
  return section.artifact === "APK";
}

/**
 * 查询所有 APK 分区的 key，用于按包名定位应用。
 * @returns APK 分区标识数组
 */
export async function listApkSectionKeys(): Promise<string[]> {
  await ensureDefaultSections();
  const rows = await prisma.appSection.findMany({
    where: { artifact: "APK" },
    select: { key: true },
  });
  return rows.map((row) => row.key);
}

/**
 * 规范化安装包类型，保证与分发方式一致。
 * @param mode 分发方式
 * @param artifact 期望的安装包类型
 * @returns 规范化后的安装包类型
 * @throws AppError 安装包应用未指定有效类型时抛出
 */
function normalizeArtifact(mode: SectionMode, artifact: SectionArtifact | undefined): SectionArtifact {
  if (mode === "WEB") return "NONE";
  const next = artifact ?? "APK";
  if (next === "NONE") {
    throw new AppError("VALIDATION_FAILED", "安装包应用必须选择安装包类型");
  }
  return next;
}

/**
 * 新建分区。
 * @param input 分区标识、名称、分发方式与安装包类型
 * @returns 新建的分区
 * @throws AppError 标识格式错误或已存在时抛出 VALIDATION_FAILED
 */
export async function createSection(input: {
  key: string;
  name: string;
  mode: SectionMode;
  artifact?: SectionArtifact;
}): Promise<AppSectionDto> {
  await ensureDefaultSections();
  const key = input.key.trim().toUpperCase();
  const name = input.name.trim();
  if (!SECTION_KEY_PATTERN.test(key)) {
    throw new AppError("VALIDATION_FAILED", "分区标识需为 2-24 位大写字母、数字或下划线，且以字母开头");
  }
  if (!name) throw new AppError("VALIDATION_FAILED", "分区名称不能为空");
  const artifact = normalizeArtifact(input.mode, input.artifact);

  const exists = await prisma.appSection.findUnique({ where: { key }, select: { id: true } });
  if (exists) throw new AppError("VALIDATION_FAILED", "该分区标识已存在");

  const max = await prisma.appSection.aggregate({ _max: { sortOrder: true } });
  const row = await prisma.appSection.create({
    data: {
      key,
      name,
      mode: input.mode,
      artifact,
      sortOrder: (max._max.sortOrder ?? -1) + 1,
    },
  });
  invalidateSectionCache();

  return {
    id: row.id,
    key: row.key,
    name: row.name,
    mode: toMode(row.mode),
    artifact: toArtifact(row.artifact),
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    appCount: 0,
  };
}

/**
 * 更新分区名称、分发方式、安装包类型、启用状态或排序。
 * 分区下已有应用时禁止修改分发方式与安装包类型，避免历史应用失去版本入口。
 * @param id 分区 ID
 * @param input 待更新字段
 * @returns 更新后的分区
 * @throws AppError 分区不存在或存在非法变更时抛出
 */
export async function updateSection(
  id: string,
  input: {
    name?: string;
    mode?: SectionMode;
    artifact?: SectionArtifact;
    enabled?: boolean;
    sortOrder?: number;
  },
): Promise<AppSectionDto> {
  const current = await prisma.appSection.findUnique({ where: { id } });
  if (!current) throw new AppError("NOT_FOUND", "分区不存在");

  const name = input.name === undefined ? undefined : input.name.trim();
  if (name !== undefined && !name) {
    throw new AppError("VALIDATION_FAILED", "分区名称不能为空");
  }

  const currentMode = toMode(current.mode);
  const currentArtifact = toArtifact(current.artifact);
  const nextMode = input.mode ?? currentMode;
  const nextArtifact = normalizeArtifact(
    nextMode,
    input.artifact ?? (nextMode === "WEB" ? undefined : currentArtifact),
  );

  const appCount = await prisma.app.count({ where: { type: current.key } });
  const changed = nextMode !== currentMode || nextArtifact !== currentArtifact;
  if (changed && appCount > 0) {
    throw new AppError(
      "VALIDATION_FAILED",
      `该分区下已有 ${appCount} 个应用，不能修改分发方式或安装包类型`,
    );
  }

  const row = await prisma.appSection.update({
    where: { id },
    data: {
      name,
      mode: nextMode,
      artifact: nextArtifact,
      enabled: input.enabled,
      sortOrder: input.sortOrder,
    },
  });
  invalidateSectionCache();

  return {
    id: row.id,
    key: row.key,
    name: row.name,
    mode: toMode(row.mode),
    artifact: toArtifact(row.artifact),
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    appCount,
  };
}

/**
 * 按给定顺序重排全部分区，单事务写入避免交错更新。
 * @param ids 有序的分区 ID 数组，需覆盖全部分区
 * @returns 重排后的分区列表
 * @throws AppError 数组与现有分区不一致时抛出 VALIDATION_FAILED
 */
export async function reorderSections(ids: string[]): Promise<AppSectionDto[]> {
  await ensureDefaultSections();
  const rows = await prisma.appSection.findMany({ select: { id: true } });
  const existing = new Set(rows.map((row) => row.id));
  if (ids.length !== rows.length || new Set(ids).size !== ids.length) {
    throw new AppError("VALIDATION_FAILED", "排序列表与现有分区不一致");
  }
  if (ids.some((id) => !existing.has(id))) {
    throw new AppError("VALIDATION_FAILED", "排序列表包含不存在的分区");
  }

  await prisma.$transaction(
    ids.map((id, index) =>
      prisma.appSection.update({ where: { id }, data: { sortOrder: index } }),
    ),
  );
  invalidateSectionCache();
  return listSections();
}

/**
 * 删除分区；分区下仍有应用时禁止删除。
 * @param id 分区 ID
 * @returns 被删除的分区记录
 * @throws AppError 分区不存在或仍有应用时抛出
 */
export async function deleteSection(id: string): Promise<{ key: string; name: string }> {
  const current = await prisma.appSection.findUnique({ where: { id } });
  if (!current) throw new AppError("NOT_FOUND", "分区不存在");

  const appCount = await prisma.app.count({ where: { type: current.key } });
  if (appCount > 0) {
    throw new AppError(
      "VALIDATION_FAILED",
      `该分区下仍有 ${appCount} 个应用，请先迁移或删除后再试`,
    );
  }

  await prisma.appSection.delete({ where: { id } });
  invalidateSectionCache();
  return { key: current.key, name: current.name };
}
