/** 后台页面传给客户端组件的应用数据（已序列化） */
export interface AdminAppData {
  id: string;
  slug: string;
  name: string;
  summary: string;
  description: string;
  type: string;
  /** 所属分区展示名称 */
  sectionName: string;
  /** 所属分区分发方式 */
  sectionMode: "RELEASE" | "WEB";
  category: string;
  tags: string[];
  webUrl: string | null;
  packageName: string | null;
  visibility: "PUBLIC" | "PRIVATE";
  pinned: boolean;
  /** 归属开发者 ID，空表示管理员直接管理 */
  developerId?: string | null;
  iconUrl: string | null;
  screenshots: string[];
}

/** 后台版本数据（已序列化） */
export interface AdminReleaseData {
  id: string;
  versionName: string;
  versionCode: number;
  changelog: string;
  fileSize: number;
  sha256: string;
  minSdk: number | null;
  forceUpdate: boolean;
  minSupportedVersionCode: number | null;
  /** 发布通道：stable 正式 | beta 测试 */
  channel: "stable" | "beta";
  /** 灰度放量百分比 0-100 */
  rolloutPercent: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  isCurrent: boolean;
  publishedAt: string | null;
  createdAt: string;
}
