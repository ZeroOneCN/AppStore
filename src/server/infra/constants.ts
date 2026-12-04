/** 分区运行模式：RELEASE 安装包应用 / WEB 网页作品 */
export const SECTION_MODES = ["RELEASE", "WEB"] as const;
export type SectionMode = (typeof SECTION_MODES)[number];

/** 安装包类型：APK 安卓 / IPA 苹果 / HAP 鸿蒙 / NONE 无安装包 */
export const SECTION_ARTIFACTS = ["APK", "IPA", "HAP", "NONE"] as const;
export type SectionArtifact = (typeof SECTION_ARTIFACTS)[number];

/** 当前已支持上传解析的安装包类型 */
export const SUPPORTED_ARTIFACTS = ["APK"] as const;

/** 默认分区：数据库为空时自动初始化，测试库同样依赖该兜底 */
export const DEFAULT_SECTIONS = [
  {
    key: "ANDROID",
    name: "Android",
    mode: "RELEASE" as SectionMode,
    artifact: "APK" as SectionArtifact,
    sortOrder: 0,
  },
  {
    key: "WEB",
    name: "网页作品",
    mode: "WEB" as SectionMode,
    artifact: "NONE" as SectionArtifact,
    sortOrder: 1,
  },
] as const;

/** 应用类型标识，取值对应后台「分区管理」维护的分区 key */
export type AppType = string;

/** 可见性：公开 / 仅管理员与归属开发者可见 */
export const VISIBILITIES = ["PUBLIC", "PRIVATE"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** 版本状态：草稿 / 已发布 / 已归档 */
export const RELEASE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

/** 下载链接签名有效期（秒） */
export const SIGN_TTL_SECONDS = 1800;

/** 管理后台会话有效期（秒），7 天 */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** 统一会话 Cookie 名称：管理员与开发者共用 */
export const SESSION_COOKIE = "appstore_session";

/** 开发者账号状态：启用 / 停用 */
export const DEVELOPER_STATUSES = ["ACTIVE", "DISABLED"] as const;
export type DeveloperStatus = (typeof DEVELOPER_STATUSES)[number];

/** 开发者注册模式：关闭 / 开放注册 / 邀请码注册 */
export const REGISTRATION_MODES = ["OFF", "OPEN", "INVITE"] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

/** 应用访问角色：归属者 / 可编辑协作者 / 只读协作者 */
export const APP_ACCESS_ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
export type AppAccessRole = (typeof APP_ACCESS_ROLES)[number];

/** 协作者角色：可编辑 / 只读 */
export const COLLABORATOR_ROLES = ["EDITOR", "VIEWER"] as const;
export type CollaboratorRole = (typeof COLLABORATOR_ROLES)[number];

/** API Key 权限范围：FULL 可读写 / READ 只读 */
export const API_KEY_SCOPES = ["FULL", "READ"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** 注册尝试限流：单 IP 每 15 分钟最多尝试次数 */
export const REGISTER_RATE_LIMIT = { maxAttempts: 10, windowMs: 15 * 60 * 1000 } as const;

/** 图标统一尺寸（像素） */
export const ICON_SIZE = 512;

/** 图标上传上限 */
export const MAX_ICON_BYTES = 2 * 1024 * 1024;

/** 单张截图上上限 */
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

/** 登录失败限流：窗口内最多尝试次数与窗口长度 */
export const LOGIN_RATE_LIMIT = { maxFailures: 5, windowMs: 5 * 60 * 1000 };

/** 更新检查接口限流：单 IP 每分钟最多请求次数 */
export const UPDATE_CHECK_RATE_LIMIT = { maxRequests: 120, windowMs: 60 * 1000 };

/** 增量更新：差分分块大小（字节），与客户端应用的补丁格式保持一致 */
export const PATCH_BLOCK_SIZE = 4096;

/** 增量更新：补丁体积超过新包该比例时视为不划算，直接走全量下载 */
export const PATCH_MIN_SAVING_RATIO = 0.9;

/** 增量更新：单条 INSERT 记录的最大长度，避免单条记录过大 */
export const PATCH_MAX_INSERT_BYTES = 256 * 1024;

/** 详情页返回的历史版本条数上限 */
export const MAX_RELEASES_IN_DETAIL = 20;
