/**
 * 设备身份解析：客户端尽量提供硬件 MAC，服务端据此派生统一设备键。
 *
 * Android 6 起系统会向第三方应用返回占位 MAC（02:00:00:00:00:00），
 * Android 10 起默认使用随机 MAC，因此这里只把「可用 MAC」当作首选，
 * 取不到时退回客户端持久化 ID。所有链路（安装事件、设备快照、统计聚合）
 * 必须调用同一个函数，否则同一台设备会因 ID 形式不同被统计成多台。
 */

/** MAC 地址格式：六段十六进制，允许冒号或短横线分隔 */
const MAC_PATTERN = /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/;
/** 系统占位 MAC：未授权或虚拟网卡返回，不能作为设备标识 */
const PLACEHOLDER_MACS = new Set([
  "02:00:00:00:00:00",
  "00:00:00:00:00:00",
  "ff:ff:ff:ff:ff:ff",
]);
/** 设备标识最大长度，与接口校验保持一致 */
const DEVICE_ID_MAX_LENGTH = 64;

/**
 * 规范化 MAC 地址：统一小写与冒号分隔，过滤占位地址与随机 MAC。
 *
 * 首字节本地管理位（0x02）为 1 的是系统随机 MAC（Android 10+ 按 SSID 轮换），
 * 换网络就会变化，不能作为设备唯一键，因此视为无效并退回客户端持久 ID。
 *
 * @param value 原始 MAC
 * @returns 形如 aa:bb:cc:dd:ee:ff 的地址，非法时返回空字符串
 */
export function normalizeDeviceMac(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toLowerCase().replace(/-/g, ":");
  if (!MAC_PATTERN.test(normalized) || PLACEHOLDER_MACS.has(normalized)) return "";
  const firstByte = Number.parseInt(normalized.slice(0, 2), 16);
  if ((firstByte & 0x02) !== 0) return "";
  return normalized;
}

/**
 * 解析设备唯一键：MAC 可用时统一派生 `mac:<12 位十六进制>`，
 * 否则退回客户端持久化 ID（ANDROID_ID 派生值或随机串）。
 *
 * @param deviceId 客户端上报的设备标识
 * @param mac 客户端上报的 MAC 地址
 * @returns 服务端统一设备键，两者都不可用时为空字符串
 */
export function resolveDeviceKey(deviceId: unknown, mac: unknown): string {
  const normalizedMac = normalizeDeviceMac(mac);
  if (normalizedMac) return `mac:${normalizedMac.replace(/:/g, "")}`;
  if (typeof deviceId !== "string") return "";
  return deviceId.trim().slice(0, DEVICE_ID_MAX_LENGTH);
}

/**
 * 掩码显示 MAC：仅保留前两段与后两段，避免后台直接暴露完整硬件地址。
 * @param mac 原始 MAC
 * @returns 形如 aa:bb:**:**:ee:ff 的文本，非法时返回空字符串
 */
export function maskDeviceMac(mac: string): string {
  const normalized = normalizeDeviceMac(mac);
  if (!normalized) return "";
  const parts = normalized.split(":");
  return `${parts[0]}:${parts[1]}:**:**:${parts[4]}:${parts[5]}`;
}

/**
 * 规范化设备型号显示名：折叠多余空白，空值统一为「未知设备」。
 * @param value 客户端上报的厂商 + 型号
 * @returns 可展示的型号名
 */
export function normalizeDeviceModel(value: unknown): string {
  if (typeof value !== "string") return "未知设备";
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 120) : "未知设备";
}

/**
 * 规范化系统版本：去掉 Android 的「(API 37)」后缀并折叠空白，
 * 使「Android 17 (API 37)」与「Android 17」在统计中合并为同一项。
 * @param value 客户端上报的系统版本
 * @returns 可展示且可聚合的系统版本名
 */
export function normalizeOsVersion(value: unknown): string {
  if (typeof value !== "string") return "未知系统";
  const cleaned = value
    .replace(/[（(]\s*API\s*\d+\s*[)）]\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 80) : "未知系统";
}
