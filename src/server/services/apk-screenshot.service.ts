import { createHash } from "node:crypto";
import sharp from "sharp";
import { listZipEntries, readZipEntries } from "./apk-icon.service";

/** 单张截图输出最长边 */
const SCREENSHOT_MAX_EDGE = 1080;

/** 单张截图输出质量 */
const SCREENSHOT_QUALITY = 82;

/** 最多返回的截图数量 */
const SCREENSHOT_LIMIT = 8;

/** 参与扫描的最大候选文件数，避免大包拖慢上传 */
const SCAN_LIMIT = 60;

/** 最小边长（像素），低于该值多为图标或装饰图 */
const MIN_EDGE = 360;

/** 最小像素面积 */
const MIN_AREA = 250_000;

/** 可接受的宽高比范围：竖屏截图约 0.45–0.65，横屏截图约 1.5–2.2 */
const MIN_RATIO = 0.4;
const MAX_RATIO = 2.6;

/** 无名图片成组判定：同尺寸图片至少这么多张，才认为是截图集 */
const GROUP_MIN_COUNT = 3;

/** 位图文件 */
const BITMAP_PATTERN = /\.(png|webp|jpe?g)$/i;

/** 文件名中带这些词的资源视为截图候选 */
const SCREENSHOT_PATTERN =
  /(screenshot|screen_?shot|scrnshot|preview|guide|intro|onboard|banner|展示图)/i;

/** 明显不是截图的资源（图标、启动图、背景、遮罩等） */
const EXCLUDE_PATTERN =
  /(ic_launcher|app_icon|notification|splash|background|_bg|bg_|shadow|mask|placeholder|avatar)/i;

/** APK 内提取到的截图候选 */
export interface ApkScreenshotCandidate {
  /** 内容哈希，用作稳定标识 */
  id: string;
  /** 展示标签，如「截图 1 · 1080×2340」 */
  label: string;
  /** 压缩后的 JPEG 内容 */
  buffer: Buffer;
  /** 输出宽度 */
  width: number;
  /** 输出高度 */
  height: number;
}

/** 读取并归一化后的候选图 */
interface EvaluatedShot {
  name: string;
  buffer: Buffer;
  width: number;
  height: number;
  area: number;
  /** 文件名是否直接命中截图关键词 */
  named: boolean;
}

/**
 * 判断 APK 内路径是否位于截图常见目录。
 * 只扫描 assets 与 drawable，mipmap 属于应用图标体系，直接排除。
 * @param name APK 内路径
 * @returns 命中返回 true
 */
function isScreenshotScope(name: string): boolean {
  return /^assets\//i.test(name) || /^res\/drawable[^/]*\//i.test(name);
}

/**
 * 读取单张图片并判断是否符合截图尺寸特征，符合时压缩为 JPEG。
 * @param source 原始图片内容
 * @param name APK 内路径
 * @param named 是否命中文件名关键词
 * @returns 归一化结果；尺寸不符或解码失败返回 null
 */
async function evaluateShot(
  source: Buffer,
  name: string,
  named: boolean,
): Promise<EvaluatedShot | null> {
  try {
    const metadata = await sharp(source).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (!width || !height) return null;

    const ratio = width / height;
    if (Math.min(width, height) < MIN_EDGE) return null;
    if (width * height < MIN_AREA) return null;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) return null;

    const scale = Math.min(1, SCREENSHOT_MAX_EDGE / Math.max(width, height));
    const outWidth = Math.max(1, Math.round(width * scale));
    const outHeight = Math.max(1, Math.round(height * scale));

    const buffer = await sharp(source)
      .resize({ width: outWidth, height: outHeight, fit: "inside" })
      .jpeg({ quality: SCREENSHOT_QUALITY, mozjpeg: true })
      .toBuffer();

    return { name, buffer, width: outWidth, height: outHeight, area: outWidth * outHeight, named };
  } catch {
    return null;
  }
}

/**
 * 从 APK 中提取截图候选。
 * APK 没有标准截图字段，这里用两级启发式：
 * 1. 文件名命中 screenshot/preview/guide 等关键词，且尺寸达到手机截图量级；
 * 2. 文件名无关键词时，同尺寸（宽高各相差 2% 内）的大图至少 3 张，视为一组介绍图。
 * 提取结果统一压缩为最长边 1080 的 JPEG，按面积从大到小返回。
 * @param filePath APK 绝对路径
 * @returns 截图候选；未命中返回空数组
 */
export async function extractScreenshotCandidates(
  filePath: string,
): Promise<ApkScreenshotCandidate[]> {
  try {
    const entries = await listZipEntries(filePath);
    const bitmaps = [...entries.keys()]
      .filter((name) => BITMAP_PATTERN.test(name))
      .filter(isScreenshotScope)
      .filter((name) => !EXCLUDE_PATTERN.test(name));

    const named = bitmaps.filter((name) =>
      SCREENSHOT_PATTERN.test(name.split("/").pop() ?? ""),
    );
    const unnamed = bitmaps
      .filter((name) => !named.includes(name))
      .sort((a, b) => (entries.get(b) ?? 0) - (entries.get(a) ?? 0));

    const scanNames = [...named, ...unnamed].slice(0, SCAN_LIMIT);
    if (scanNames.length === 0) return [];

    const files = await readZipEntries(filePath, new Set(scanNames));
    const evaluated: EvaluatedShot[] = [];
    for (const name of scanNames) {
      const source = files.get(name);
      if (!source) continue;
      const shot = await evaluateShot(source, name, named.includes(name));
      if (shot) evaluated.push(shot);
    }
    if (evaluated.length === 0) return [];

    const namedHits = evaluated.filter((item) => item.named);
    let picked = namedHits;

    // 没有关键词命中时，按尺寸聚类找「介绍图组」，单张或多尺寸混杂直接放弃，避免误把背景图当截图
    if (picked.length === 0) {
      const groups = new Map<string, EvaluatedShot[]>();
      for (const item of evaluated) {
        const key = `${Math.round(item.width / 16)}x${Math.round(item.height / 16)}`;
        groups.set(key, [...(groups.get(key) ?? []), item]);
      }
      const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
      if (best && best.length >= GROUP_MIN_COUNT) picked = best;
    }

    const seen = new Set<string>();
    const unique: Array<{ buffer: Buffer; width: number; height: number; area: number }> = [];
    for (const item of picked.sort((a, b) => b.area - a.area)) {
      const id = createHash("sha1").update(item.buffer).digest("hex").slice(0, 16);
      if (seen.has(id)) continue;
      seen.add(id);
      unique.push(item);
    }

    return unique.slice(0, SCREENSHOT_LIMIT).map((item, index) => ({
      id: createHash("sha1").update(item.buffer).digest("hex").slice(0, 16),
      label: `截图 ${index + 1} · ${item.width}×${item.height}`,
      buffer: item.buffer,
      width: item.width,
      height: item.height,
    }));
  } catch {
    return [];
  }
}
