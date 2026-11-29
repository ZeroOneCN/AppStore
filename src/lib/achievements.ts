/** 成就指标：覆盖下载、安装与产出维度 */
export const ACHIEVEMENT_METRICS = [
  "DOWNLOAD_TOTAL",
  "INSTALL_TOTAL",
  "APP_COUNT",
  "PUBLISHED_APP_COUNT",
  "SINGLE_APP_DOWNLOAD",
  "SINGLE_APP_INSTALL",
] as const;

/** 成就指标类型 */
export type AchievementMetric = (typeof ACHIEVEMENT_METRICS)[number];

/** 指标中文名称与说明，供管理员配置与开发者进度展示 */
export const ACHIEVEMENT_METRIC_INFO: Record<
  AchievementMetric,
  { label: string; description: string }
> = {
  DOWNLOAD_TOTAL: { label: "累计下载", description: "名下所有应用的下载次数之和" },
  INSTALL_TOTAL: { label: "累计安装", description: "名下所有应用的安装次数之和（含更新）" },
  APP_COUNT: { label: "应用数量", description: "名下应用总数，含私有与草稿" },
  PUBLISHED_APP_COUNT: { label: "已发布应用", description: "拥有当前线上版本的应用数量" },
  SINGLE_APP_DOWNLOAD: { label: "单应用下载", description: "任一应用的下载次数达到阈值" },
  SINGLE_APP_INSTALL: { label: "单应用安装", description: "任一应用的安装次数达到阈值" },
};

/**
 * 判断字符串是否为受支持的成就指标。
 * @param value 指标字符串
 * @returns 是否为合法指标
 */
export function isAchievementMetric(value: string): value is AchievementMetric {
  return ACHIEVEMENT_METRICS.includes(value as AchievementMetric);
}

/** 预设成就图标标识 */
export const ACHIEVEMENT_ICONS = [
  "trophy",
  "rocket",
  "download",
  "install",
  "star",
  "crown",
  "flame",
  "medal",
] as const;

/** 成就图标类型 */
export type AchievementIcon = (typeof ACHIEVEMENT_ICONS)[number];

/** 预设图标的 SVG 路径，管理员与开发者界面共用 */
export const ACHIEVEMENT_ICON_PATHS: Record<AchievementIcon, string> = {
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4Zm-3 1H3v2a3 3 0 0 0 3 3m15-5h-2v2a3 3 0 0 1-3 3M12 13v5m-4 3h8",
  rocket: "M5 15c-1 1-1 4-1 4s3 0 4-1m4-11c4-4 8-3 8-3s1 4-3 8l-4 4-5-5 4-4Zm-1 6 1 4m-5-5 4 1",
  download: "M12 4v11m0 0 4-4m-4 4-4-4M4 19h16",
  install: "M12 3v9m0 0 3-3m-3 3L9 9M5 15v5h14v-5",
  star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z",
  crown: "M3 8l4 3 5-7 5 7 4-3-2 11H5L3 8Zm4 11h10",
  flame: "M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-6 1-8Z",
  medal: "M8 3 5 8m11-5 3 5M8 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0Zm2 5-1 4 3-2 3 2-1-4",
};

/** 预设图标中文名称 */
export const ACHIEVEMENT_ICON_LABEL: Record<AchievementIcon, string> = {
  trophy: "奖杯",
  rocket: "火箭",
  download: "下载",
  install: "安装",
  star: "星标",
  crown: "皇冠",
  flame: "火焰",
  medal: "奖章",
};

/**
 * 判断字符串是否为预设图标。
 * @param value 图标标识
 * @returns 是否为预设图标
 */
export function isAchievementIcon(value: string): value is AchievementIcon {
  return ACHIEVEMENT_ICONS.includes(value as AchievementIcon);
}

/** 成就模板：管理员新建时一键套用的参考配置 */
export interface AchievementTemplate {
  id: string;
  name: string;
  description: string;
  icon: AchievementIcon;
  metric: AchievementMetric;
  threshold: number;
}

/** 内置成就模板，覆盖各指标与常见达成档位 */
export const ACHIEVEMENT_TEMPLATES: AchievementTemplate[] = [
  {
    id: "first-release",
    name: "初次上架",
    description: "发布第一个线上版本",
    icon: "rocket",
    metric: "PUBLISHED_APP_COUNT",
    threshold: 1,
  },
  {
    id: "three-apps",
    name: "应用新星",
    description: "名下应用达到 3 个",
    icon: "star",
    metric: "APP_COUNT",
    threshold: 3,
  },
  {
    id: "ten-apps",
    name: "多产开发者",
    description: "名下应用达到 10 个",
    icon: "medal",
    metric: "APP_COUNT",
    threshold: 10,
  },
  {
    id: "download-100",
    name: "下载破百",
    description: "累计下载达到 100 次",
    icon: "download",
    metric: "DOWNLOAD_TOTAL",
    threshold: 100,
  },
  {
    id: "download-1000",
    name: "下载达人",
    description: "累计下载达到 1000 次",
    icon: "download",
    metric: "DOWNLOAD_TOTAL",
    threshold: 1000,
  },
  {
    id: "install-100",
    name: "安装新星",
    description: "累计安装达到 100 次",
    icon: "install",
    metric: "INSTALL_TOTAL",
    threshold: 100,
  },
  {
    id: "install-1000",
    name: "安装达人",
    description: "累计安装达到 1000 次",
    icon: "install",
    metric: "INSTALL_TOTAL",
    threshold: 1000,
  },
  {
    id: "hot-app",
    name: "爆款应用",
    description: "单应用下载达到 1000 次",
    icon: "flame",
    metric: "SINGLE_APP_DOWNLOAD",
    threshold: 1000,
  },
  {
    id: "beloved-app",
    name: "口碑之作",
    description: "单应用安装达到 500 次",
    icon: "crown",
    metric: "SINGLE_APP_INSTALL",
    threshold: 500,
  },
];

/** 管理员成就条目 */
export interface AdminAchievementItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  metric: AchievementMetric;
  threshold: number;
  enabled: boolean;
  sortOrder: number;
  /** 已解锁的开发者数量 */
  unlockCount: number;
}

/** 开发者成就墙条目 */
export interface DeveloperAchievementItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  metric: AchievementMetric;
  metricLabel: string;
  threshold: number;
  /** 当前指标实际值 */
  progressValue: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

/** 待弹窗通知的已解锁成就 */
export interface PendingAchievementItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  threshold: number;
  unlockedAt: string;
}

/** 成就解锁明细 */
export interface AchievementUnlockDetail {
  id: string;
  name: string;
  unlockedCount: number;
  developers: Array<{
    id: string;
    username: string;
    displayName: string;
    unlockedAt: string;
    /** 是否为管理员手动发放 */
    manual: boolean;
  }>;
}
