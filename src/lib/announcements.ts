/** 公告展示样式 */
export const ANNOUNCEMENT_STYLES = ["MARQUEE", "CAROUSEL", "CARD"] as const;

/** 公告展示样式类型 */
export type AnnouncementStyle = (typeof ANNOUNCEMENT_STYLES)[number];

/** 样式中文名称 */
export const ANNOUNCEMENT_STYLE_LABEL: Record<AnnouncementStyle, string> = {
  MARQUEE: "跑马灯",
  CAROUSEL: "轮播卡片",
  CARD: "普通横幅",
};

/**
 * 判断字符串是否为支持的公告样式。
 * @param value 样式字符串
 * @returns 是否为支持的样式
 */
export function isAnnouncementStyle(value: string): value is AnnouncementStyle {
  return ANNOUNCEMENT_STYLES.includes(value as AnnouncementStyle);
}

/** 管理员公告列表项 */
export interface AdminAnnouncementItem {
  id: string;
  title: string;
  content: string;
  style: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  readCount: number;
}

/** 开发者可见公告 */
export interface DeveloperAnnouncementItem {
  id: string;
  title: string;
  content: string;
  style: string;
  createdAt: string;
  readAt: string | null;
}

/** 公告已读详情 */
export interface AnnouncementReadDetail {
  id: string;
  title: string;
  total: number;
  readCount: number;
  unreadCount: number;
  developers: Array<{
    id: string;
    username: string;
    displayName: string;
    readAt: string | null;
  }>;
}
