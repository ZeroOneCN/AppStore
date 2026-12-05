/**
 * 设备身份解析：客户端尽量提供硬件 MAC，服务端据此派生统一设备键。
 *
 * Android 6 起系统会向第三方应用返回占位 MAC（02:00:00:00:00:00），
 * Android 10 起默认使用随机 MAC，因此这里只把「可用 MAC」当作首选，
 * 取不到时退回客户端持久化 ID。所有链路（安装事件、设备快照、统计聚合）
 * 必须调用同一个函数，否则同一台设备会因 ID 形式不同被统计成多台。
 */

import androidDeviceNames from "../data/android-device-names.json";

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
 * 解析设备唯一键。
 *
 * 优先级：ANDROID_ID 派生键（`aid:`）> 可用硬件 MAC（`mac:`）> 客户端持久 ID。
 * ANDROID_ID 在 Android 8 起按「签名 + 用户 + 设备」分配，卸载重装不变，
 * 也不会像 Wi-Fi MAC 那样被系统随机化，是当前唯一可靠的长期设备键；
 * MAC 仅在 ANDROID_ID 缺失时兜底，早期随机串则原样保留，避免同一台设备再出现新键。
 *
 * @param deviceId 客户端上报的设备标识
 * @param mac 客户端上报的 MAC 地址
 * @returns 服务端统一设备键，两者都不可用时为空字符串
 */
export function resolveDeviceKey(deviceId: unknown, mac: unknown): string {
  const id = typeof deviceId === "string" ? deviceId.trim().slice(0, DEVICE_ID_MAX_LENGTH) : "";
  if (id.startsWith("aid:")) return id;
  const normalizedMac = normalizeDeviceMac(mac);
  if (normalizedMac) return `mac:${normalizedMac.replace(/:/g, "")}`;
  return id;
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

/** 设备库：Android 内部型号 → 厂商市场名，来自 device_identifiers 数据集 */
const DEVICE_NAME_INDEX = new Map<string, string>(
  Object.entries(androidDeviceNames as Record<string, string>).map(([code, name]) => [
    code.toLowerCase(),
    name,
  ]),
);

/** 客户端上报串里可能出现的厂商前缀，长词优先匹配 */
const VENDOR_PREFIXES = [
  "Black Shark",
  "BlackShark",
  "Motorola",
  "OnePlus",
  "Samsung",
  "HUAWEI",
  "HONOR",
  "Xiaomi",
  "Redmi",
  "POCO",
  "realme",
  "OPPO",
  "Google",
  "Nothing",
  "Lenovo",
  "ASUS",
  "Sony",
  "Nokia",
  "vivo",
  "iQOO",
  "Meizu",
  "nubia",
  "TECNO",
  "Infinix",
  "Fujitsu",
  "Sharp",
  "TCL",
  "itel",
  "ZTE",
  "HTC",
];

/** 已带品牌的判断词：命中时不重复拼接厂商前缀 */
const BRAND_WORDS = [
  "black shark",
  "blackshark",
  "motorola",
  "oneplus",
  "samsung",
  "huawei",
  "honor",
  "xiaomi",
  "redmi",
  "poco",
  "realme",
  "oppo",
  "google",
  "nothing",
  "lenovo",
  "asus",
  "sony",
  "nokia",
  "vivo",
  "iqoo",
  "meizu",
  "nubia",
  "tecno",
  "infinix",
  "fujitsu",
  "sharp",
  "tcl",
  "itel",
  "zte",
  "htc",
  "apple",
];

/**
 * 判断名称是否已经带上厂商品牌。
 * @param name 市场名
 * @returns 已带品牌返回 true
 */
function hasBrand(name: string): boolean {
  const lower = name.toLowerCase();
  return BRAND_WORDS.some((brand) => lower === brand || lower.startsWith(`${brand} `));
}

/**
 * 名称缺少品牌时补上厂商前缀。
 * @param name 市场名或型号
 * @param vendor 厂商名
 * @returns 展示名
 */
function withBrand(name: string, vendor: string): string {
  const value = name.trim();
  if (!value || !vendor) return value;
  if (hasBrand(value) || value.toLowerCase().includes(vendor.toLowerCase())) return value;
  return `${vendor} ${value}`;
}

/**
 * 从裸型号前缀推断厂商，仅在设备库名称缺品牌时兜底。
 * @param code 内部型号
 * @returns 推断出的厂商名，无法判断时为空
 */
function inferVendor(code: string): string {
  const value = code.trim();
  if (/^SM-/i.test(value)) return "Samsung";
  if (/^CPH\d+/i.test(value)) return "OPPO";
  if (/^V\d{4}/i.test(value)) return "vivo";
  if (/^LE\d+/i.test(value)) return "Lenovo";
  if (/^M2\d{3}/i.test(value)) return "Xiaomi";
  if (/^\d{5}[A-Z0-9]/i.test(value)) return "Xiaomi";
  if (/^Pixel/i.test(value)) return "Google";
  if (/^iPhone|^iPad/i.test(value)) return "Apple";
  return "";
}

/**
 * 拆出厂商前缀与内部型号。
 * @param value 客户端上报的「厂商 + 型号」
 * @returns 厂商与型号；没有厂商前缀时 vendor 为空
 */
function splitVendor(value: string): { vendor: string; model: string } {
  const lower = value.toLowerCase();
  for (const vendor of VENDOR_PREFIXES) {
    const prefix = vendor.toLowerCase();
    if (lower === prefix) return { vendor, model: "" };
    if (lower.startsWith(`${prefix} `)) {
      return { vendor, model: value.slice(vendor.length).trim() };
    }
  }
  return { vendor: "", model: value };
}

/**
 * 规范化设备型号显示名。
 *
 * 优先把 Android 内部型号（如 23127PN0CC、V2324A、SM-G981B）翻译成
 * 厂商市场名（Xiaomi 14、vivo X100 Pro、Samsung Galaxy S20 5G），
 * 设备库未收录时保留「厂商 + 型号」，避免统计里只剩一串代号。
 * 空值统一为「未知设备」。
 *
 * @param value 客户端上报的厂商 + 型号
 * @returns 可展示的型号名
 */
export function normalizeDeviceModel(value: unknown): string {
  if (typeof value !== "string") return "未知设备";
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return "未知设备";

  const { vendor, model } = splitVendor(cleaned);
  const mapped =
    DEVICE_NAME_INDEX.get(cleaned.toLowerCase()) ??
    (model ? DEVICE_NAME_INDEX.get(model.toLowerCase()) : undefined);

  if (mapped) {
    const display = withBrand(mapped, vendor || inferVendor(model || cleaned));
    return display.slice(0, 120);
  }

  // 设备库未收录：能推断出厂商时补品牌，至少不只剩一串代号
  const guessed = vendor || inferVendor(model || cleaned);
  return withBrand(cleaned, guessed).slice(0, 120);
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
