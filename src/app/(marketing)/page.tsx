import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageViewTracker } from "@/components/analytics/page-view-tracker";
import { CodeShowcase } from "@/components/marketing/code-showcase";
import { FaqList } from "@/components/marketing/faq-list";
import { HeroStage } from "@/components/marketing/hero-stage";
import { SectionHeading } from "@/components/marketing/section-heading";
import { SpikeMark } from "@/components/marketing/spike-mark";
import { getPublicClientApp } from "@/server/services/app.service";
import { getSiteSettings } from "@/server/services/settings.service";

export const metadata = {
  title: "应用仓库 · 一个仓库，装下所有应用版本",
  description:
    "应用仓库：自托管的应用分发与更新通道。上传 APK 自动解析，版本回滚、签名下载、更新检查接口与客户端自动更新，数据留在自己的服务器。",
};

/** 01 · 是什么：三张定位卡 */
const POSITIONING = [
  {
    index: "01",
    title: "自托管仓库",
    description:
      "应用信息、安装包、图标与截图存放在自己的磁盘。版本独立推进，历史版本随时回滚。",
  },
  {
    index: "02",
    title: "更新通道",
    description:
      "客户端启动时请求一次，拿到新版本、更新日志与带签名的下载地址，按 SHA-256 校验。",
  },
  {
    index: "03",
    title: "分权控制台",
    description:
      "管理员与开发者共用登录入口，按角色进入各自控制台；私有应用不进公开列表。",
  },
];

/** 02 · 接入：三步 */
const STEPS = [
  {
    index: "01",
    title: "上传安装包",
    description: "选择 APK，自动解析包名、版本、图标与截图，暂存为待发布版本。",
  },
  {
    index: "02",
    title: "确认并发布",
    description: "补充文案与可见性，保存后立即成为当前版本，可随时回滚。",
  },
  {
    index: "03",
    title: "客户端请求",
    description: "调用更新检查或一站式同步接口，按返回的签名地址下载并校验。",
  },
];

/** 03 · 能力：六项 */
const CAPABILITIES = [
  {
    title: "上传即解析",
    tag: "发布",
    description: "读取包名、版本号、最低系统、图标与截图，人工只填文案。",
  },
  {
    title: "版本与回滚",
    tag: "版本",
    description: "保留历史版本，当前线上版本一键切换，客户端拿到的始终一致。",
  },
  {
    title: "更新检查接口",
    tag: "接口",
    description: "返回是否有更新、强制更新标记、最低支持版本与签名直链。",
  },
  {
    title: "一站式同步",
    tag: "客户端",
    description: "一次请求拿到全部已装应用的更新，同时回传设备与版本快照。",
  },
  {
    title: "私有分发",
    tag: "权限",
    description: "按应用设置可见性，私有应用只对归属开发者与管理员开放。",
  },
  {
    title: "数据与洞察",
    tag: "数据",
    description: "访问、下载、安装、设备与版本分布一并统计，旧版本在用设备一目了然。",
  },
];

/** 04 · 对比：五行 */
const COMPARE_ROWS = [
  { dimension: "上架流程", market: "提交审核，受平台规则约束", self: "上传即发布" },
  { dimension: "数据归属", market: "统计与设备数据留在平台", self: "全部保存在自己的服务器" },
  { dimension: "更新通道", market: "使用平台更新机制", self: "接口内容自己定义" },
  { dimension: "私有分发", market: "通常不支持或需企业资质", self: "按应用开关" },
  { dimension: "安装包托管", market: "平台托管，格式与容量受限", self: "本地磁盘，大小自定" },
];

/**
 * 首页数据区：只读取站点名与客户端下载入口，不遍历公开应用、不输出统计。
 * @returns 宣传首页主体
 */
async function MarketingContent() {
  await connection();
  const [{ siteName }, clientApp] = await Promise.all([getSiteSettings(), getPublicClientApp()]);
  const downloadHref = clientApp ? `/apps/${clientApp.slug}` : "/apps";

  return (
    <div className="flex flex-1 flex-col">
      <PageViewTracker path="/" />

      {/* Hero：一句话定位 + 宽幅产品舞台 */}
      <section className="mk-hero">
        <div className="mk-wrap mk-hero__inner">
          <p className="mk-eyebrow">
            <SpikeMark className="mk-spike" />
            自托管应用分发
          </p>
          <h1>
            一个仓库，装下<em>所有应用版本</em>。
          </h1>
          <p className="mk-hero__sub">
            安装包、历史版本与更新通道都留在自己的服务器，客户端一次请求完成更新检查。
          </p>
          <div className="mk-hero__actions">
            <Link className="mk-btn mk-btn--primary" href={downloadHref}>
              下载 Android 客户端
            </Link>
            <Link className="mk-btn mk-btn--secondary" href="/docs">
              阅读接入文档
            </Link>
          </div>
          <p className="mk-hero__meta">无需 SDK · 签名下载 · 支持增量更新</p>
        </div>

        <HeroStage siteName={siteName} />
      </section>

      {/* 01 · 是什么 */}
      <section className="mk-band mk-band--soft" id="what">
        <div className="mk-wrap">
          <SectionHeading
            eyebrow="01 / 是什么"
            title="不是应用市场，是一条完整的分发链路。"
            description="从安装包上传、版本发布，到客户端的更新检查与签名下载，全部由自己掌握。"
          />
          <div className="mk-grid3">
            {POSITIONING.map((item) => (
              <article className="mk-feature" key={item.index}>
                <span className="mk-feature__num">{item.index}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 02 · 接入：深色带 + 代码窗 */}
      <section className="mk-band mk-band--dark" id="integrate">
        <div className="mk-wrap mk-integrate">
          <div>
            <p className="mk-eyebrow">
              <SpikeMark className="mk-spike" />
              02 / 接入
            </p>
            <h2>控制台完成发布，客户端只加一个请求。</h2>
            <p>
              不引入 SDK，也不改动构建流程。更新检查是标准 HTTP 接口，任何能发请求的客户端都能接入。
            </p>
            <ol className="mk-steps">
              {STEPS.map((step) => (
                <li key={step.index}>
                  <span className="mk-steps__no">{step.index}</span>
                  <div>
                    <b>{step.title}</b>
                    <p>{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <CodeShowcase />
        </div>
      </section>

      {/* 03 · 能力 */}
      <section className="mk-band" id="features">
        <div className="mk-wrap">
          <SectionHeading
            eyebrow="03 / 能力"
            title="每一项都能单独使用。"
            description="覆盖从上传解析到客户端更新的完整链路，按需要取用。"
          />
          <div className="mk-tiles">
            {CAPABILITIES.map((item) => (
              <article className="mk-tile" key={item.title}>
                <div className="mk-tile__head">
                  <h3>{item.title}</h3>
                  <span className="mk-tile__tag">{item.tag}</span>
                </div>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 04 · 对比 */}
      <section className="mk-band mk-band--soft" id="compare">
        <div className="mk-wrap mk-split">
          <div>
            <p className="mk-eyebrow">04 / 对比</p>
            <h2>什么时候适合自建。</h2>
            <p>
              应用只发给固定用户、内部团队或自己的多台设备时，自建仓库通常比第三方市场更省事。
            </p>
            <p>不需要上架审核，也不需要把设备数据交给平台。</p>
          </div>
          <div className="mk-compare-wrap">
            <table className="mk-compare">
              <thead>
                <tr>
                  <th>维度</th>
                  <th>第三方应用市场</th>
                  <th>应用仓库</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((row) => (
                  <tr key={row.dimension}>
                    <td>{row.dimension}</td>
                    <td>{row.market}</td>
                    <td>{row.self}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 05 · 问答 */}
      <section className="mk-band" id="faq">
        <div className="mk-wrap">
          <SectionHeading eyebrow="05 / 问答" title="接入前常被问到的。" />
          <FaqList />
        </div>
      </section>

      {/* 下载行动区 */}
      <section className="mk-band mk-band--cta" id="download">
        <div className="mk-wrap">
          <div className="mk-callout">
            <div>
              <h2>下载 Android 客户端</h2>
              <p>
                在手机上浏览、安装与更新；已安装的应用直接显示「打开」。客户端自身也通过同一套通道升级。
              </p>
              <div className="mk-callout__meta">
                <span>Android 8.0 及以上</span>
                <span>增量更新与断点续传</span>
                <span>安装包由应用仓库统一分发</span>
              </div>
            </div>
            <div className="mk-callout__actions">
              <Link className="mk-btn mk-btn--cream" href={downloadHref}>
                获取最新版本
              </Link>
              <Link className="mk-callout__link" href="/docs">
                安装说明
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 首页骨架：保持与首屏相同的奶油底色与区块节奏。
 * @returns 占位结构
 */
function MarketingSkeleton() {
  return (
    <div className="mk-wrap flex animate-pulse flex-col gap-6 pt-24" aria-hidden>
      <div className="h-4 w-36 rounded bg-black/[0.06]" />
      <div className="h-16 w-full max-w-3xl rounded-[12px] bg-black/[0.06]" />
      <div className="h-5 w-2/3 max-w-xl rounded bg-black/[0.05]" />
      <div className="mt-8 h-[436px] w-full rounded-[18px] bg-black/[0.08]" />
    </div>
  );
}

/**
 * 宣传首页：介绍是什么、如何接入、能实现什么。
 * @returns 页面内容
 */
export default function MarketingPage() {
  return (
    <Suspense fallback={<MarketingSkeleton />}>
      <MarketingContent />
    </Suspense>
  );
}
