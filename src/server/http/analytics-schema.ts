/** 上报路径最大长度 */
const PATH_MAX_LENGTH = 255;
/** 来源地址最大长度 */
const REFERRER_MAX_LENGTH = 512;

/**
 * 规范化页面路径：必须是站内以 / 开头的路径，并限制长度。
 * @param value 原始路径
 * @returns 合法路径，非法时返回 null
 */
export function normalizeReportPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path || path.length > PATH_MAX_LENGTH || !path.startsWith("/")) return null;
  return path;
}

/**
 * 规范化来源地址：仅保留 http/https 的协议与域名，拒绝 javascript: 等伪协议。
 * @param value 原始来源地址
 * @returns 规范化后的来源，非法或超长时返回空字符串
 */
export function normalizeReferrer(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > REFERRER_MAX_LENGTH) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return `${url.protocol}//${url.host}`;
  } catch {
    return "";
  }
}

/**
 * 规范化短文本字段（渠道、设备型号、系统版本等）。
 * @param value 原始值
 * @param maxLength 最大保留长度
 * @returns 截断后的文本
 */
export function normalizeShortText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

/**
 * 规范化应用 ID：仅接受长度受限的字符串。
 * @param value 原始值
 * @returns 合法 ID 或 null
 */
export function normalizeAppId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return id && id.length <= 64 ? id : null;
}
