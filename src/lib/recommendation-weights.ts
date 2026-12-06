/**
 * 潮汐指数（TideScore）维度权重，前后台共用，避免展示与计算漂移。
 */
export const TIDE_WEIGHTS = {
  /** 长期口碑：累计下载量的对数归一化 */
  popularity: 35,
  /** 近期热度：近 30 天安装/下载/浏览事件量 */
  heat: 20,
  /** 增长动能：近 7 天日均事件相对近 30 天日均值的提升倍数 */
  momentum: 20,
  /** 内容新鲜度：发布 180 天内线性衰减 */
  freshness: 10,
  /** 运营置顶：管理员置顶直接加分 */
  pinned: 10,
  /** 下载转化：安装数 / 下载数 */
  conversion: 5,
} as const;

/** 潮汐指数维度键 */
export type TideDimension = keyof typeof TIDE_WEIGHTS;

/** 同一分类在榜单中的默认上限，保证内容多样性 */
export const MAX_PER_CATEGORY = 2;
