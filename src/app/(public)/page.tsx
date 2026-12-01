import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppCard } from "@/components/app-card";
import { PageViewTracker } from "@/components/analytics/page-view-tracker";
import { getRequestOrigin } from "@/server/http/base-url";
import { listPublicApps } from "@/server/services/app.service";
import { getRankingApps } from "@/server/services/recommendation.service";
import { listEnabledSections } from "@/server/services/section.service";
import { getSiteSettings } from "@/server/services/settings.service";

/** 平台能力列表 */
const CAPABILITIES = [
  {
    title: "自动解析 APK",
    description: "上传安装包即解析包名、版本号与最低系统，无需手工填写。",
    path: "M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7ZM3 8.5 12 14l9-5.5M12 14v7",
  },
  {
    title: "版本回滚",
    description: "保留历史版本，随时切换当前版本，客户端获取始终一致。",
    path: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5",
  },
  {
    title: "更新检查 API",
    description: "一个 GET 接口返回是否有更新、强制更新标记与下载地址。",
    path: "m9 8-4 4 4 4m6-8 4 4-4 4",
  },
  {
    title: "账号权限分级",
    description: "管理员与开发者共用登录入口，会话角色自动隔离可见范围。",
    path: "M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6l-8-3Zm-3 9 2 2 4-4",
  },
  {
    title: "私有应用",
    description: "按应用设置可见性，草稿与私有版本不会出现在公开接口。",
    path: "M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5V11Z",
  },
  {
    title: "签名下载",
    description: "下载链接带时效签名，防止被长期外链与恶意抓取。",
    path: "M10 14a4 4 0 0 1 0-5.7l2.3-2.3a4 4 0 0 1 5.7 5.7L16.7 13M14 10a4 4 0 0 1 0 5.7l-2.3 2.3a4 4 0 0 1-5.7-5.7L7.3 11",
  },
];

/** 首屏接入概览：不展示代码，只保留最关键的三个动作 */
const ACCESS_STEPS = [
  { title: "发起检查", description: "调用一次更新检查接口" },
  { title: "拿到结果", description: "版本对比与强制更新标记" },
  { title: "下载校验", description: "签名地址 + SHA-256 校验" },
];

/** 三步接入指引 */
const STEPS = [
  {
    title: "创建应用",
    description: "填写名称、包名与分类，Android 应用会在上传后自动补全版本信息。",
  },
  {
    title: "上传 APK",
    description: "上传安装包即可发布为当前版本，可附加更新日志与强制更新标记。",
  },
  {
    title: "客户端接入",
    description: "在应用内调用更新检查接口，按返回结果提示下载并校验 SHA-256。",
  },
];

/** 首页展示的联系邮箱 */
const CONTACT_EMAIL = "service@01iot.top";

/**
 * 首页数据区：读取公开应用并渲染宣传内容。
 * @returns 首页主体
 */
async function HomeContent() {
  await connection();
  const apps = await listPublicApps({ sort: "recent" });
  // 编辑精选：人工排序优先，空位按最新发布补齐，共 6 个
  const editorPicks = await getRankingApps("EDITOR");

  // 首页展示全部已发布作品，不再截断为 6 个
  const featured = apps;
  const downloads = apps.reduce((sum, app) => sum + app.downloadCount, 0);
  const sections = await listEnabledSections();
  const sectionCounts = sections.map((section) => ({
    label: section.name,
    value: apps.filter((app) => app.type === section.key).length,
  }));
  // 分区超过两个时，第一个分区单独展示，其余聚合为「其他分区」，与其余统计一起固定为四张卡片
  const sectionStats =
    sectionCounts.length > 2
      ? [
          sectionCounts[0],
          {
            label: "其他分区",
            value: sectionCounts.slice(1).reduce((sum, item) => sum + item.value, 0),
          },
        ]
      : sectionCounts.slice(0, 2);
  // 固定一行四个统计：前两个为总览，其余优先展示分区数量
  const statItems: Array<{ label: string; value: number; tone?: "brand" }> = [
    { label: "应用", value: apps.length, tone: "brand" as const },
    { label: "累计下载", value: downloads },
    ...sectionStats,
    { label: "已发布", value: apps.filter((app) => app.currentVersion).length },
    { label: "私有", value: apps.filter((app) => app.visibility === "PRIVATE").length },
  ].slice(0, 4);
  const { siteName } = await getSiteSettings();
  const origin = await getRequestOrigin();
  const checkEndpoint = `${origin}/api/update/check`;
  // 商店自身客户端：优先按包名匹配，兜底按访问标识匹配，用于首屏下载入口与在线调试示例
  const clientApp =
    apps.find((app) => app.packageName === "com.appstore.appstore_client") ??
    apps.find((app) => app.slug === "appstore-client") ??
    null;
  const tryApp = clientApp ?? apps.find((app) => app.packageName) ?? null;
  const tryUrl = tryApp?.packageName
    ? `${checkEndpoint}?packageName=${encodeURIComponent(tryApp.packageName)}&versionCode=1`
    : null;

  return (
    <div className="flex flex-1 flex-col">
      <PageViewTracker path="/" />

      {/* Hero：深空极光底 + 56px 展示字，右侧为玻璃质感接入概览 */}
      <section className="hero-aurora">
        <div className="page-shell pt-14 pb-14 sm:pt-20 sm:pb-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="min-w-0">
              <p className="text-[12px] font-medium tracking-[0.16em] text-[#8fb6ff] uppercase">
                应用分发中心 · 已收录 {apps.length} 个应用
              </p>
              <h1 className="mt-4 text-[40px] leading-[1.07] font-semibold tracking-[-0.028em] text-white sm:text-[56px]">
                把应用分发
                <br />
                <span className="aurora-text">做成自己的商店</span>
              </h1>
              <p className="mt-5 max-w-xl text-[15px] leading-7 text-white/70 sm:text-[17px] sm:leading-[1.47]">
                {siteName} 托管 Android 安装包与网页作品，提供版本管理、历史回滚、签名下载与客户端更新检查。
                数据存储在自建服务器上，无需依赖第三方应用市场。
              </p>

              <div className="btn-group mt-8 max-w-md">
                {clientApp ? (
                  <>
                    <Link href={`/apps/${clientApp.slug}`} className="btn-light">
                      下载 Android 客户端
                    </Link>
                    <Link href="/apps" className="btn-on-dark">
                      浏览全部应用
                    </Link>
                  </>
                ) : (
                  <>
                    <Link href="/apps" className="btn-light">
                      浏览应用
                    </Link>
                    <Link href="/docs" className="btn-on-dark">
                      查看接入文档
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-white/55">
                {clientApp?.currentVersion ? (
                  <span className="tabular-nums">
                    客户端 v{clientApp.currentVersion.versionName}（{clientApp.currentVersion.versionCode}）
                  </span>
                ) : null}
                {clientApp ? (
                  <Link href="/docs" className="font-normal text-[#8ef0ff] transition hover:text-white">
                    查看接入文档 →
                  </Link>
                ) : null}
              </div>

              <dl className="mt-10 grid max-w-xl grid-cols-2 gap-x-6 gap-y-6 border-t border-white/15 pt-6 sm:grid-cols-4">
                {statItems.map((item) => (
                  <div key={item.label} className="min-w-0">
                    <dt className="text-[11px] leading-none text-white/50">{item.label}</dt>
                    <dd
                      className={`mt-2 text-[26px] leading-none font-semibold tracking-[-0.022em] tabular-nums ${
                        item.tone === "brand" ? "text-[#8ef0ff]" : "text-white"
                      }`}
                    >
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* 接入概览：深色玻璃面板，与极光底形成层级 */}
            <div className="min-w-0">
              <div className="aurora-panel p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[17px] font-semibold tracking-[-0.01em] text-white">
                    接入很轻，一次请求就够
                  </p>
                  <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] leading-none text-white/70">
                    无需 SDK
                  </span>
                </div>
                <p className="mt-2 text-[13px] leading-6 text-white/60">
                  客户端启动时调用一次，直接拿到版本、更新日志与签名下载地址。
                </p>

                <ol className="mt-6 space-y-0">
                  {ACCESS_STEPS.map((item, index) => (
                    <li
                      key={item.title}
                      className="flex items-center gap-3 border-t border-white/10 py-3 first:border-0 first:pt-0"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-semibold text-[#8ef0ff] tabular-nums">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-white">{item.title}</p>
                        <p className="truncate text-[12px] text-white/55">{item.description}</p>
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="mt-5 flex flex-wrap gap-1.5">
                  {["断点续传", "SHA-256 校验", "强制更新"].map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] leading-none text-white/65"
                    >
                      {label}
                    </span>
                  ))}
                </div>

                <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-[12px] text-white/55">
                  <span className="hidden sm:inline">下载链接 10 分钟有效</span>
                  <div className="flex items-center gap-4">
                    {tryUrl ? (
                      <a
                        href={tryUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-normal text-[#8ef0ff] transition hover:text-white"
                      >
                        在线试试 →
                      </a>
                    ) : null}
                    <Link
                      href="/docs"
                      className="shrink-0 font-normal text-[#8ef0ff] transition hover:text-white"
                    >
                      完整文档 →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 编辑精选：人工挑选 6 个作品 */}
      {editorPicks.length > 0 ? (
        <section className="page-shell py-14 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="section-title text-ink">编辑精选</h2>
              <p className="mt-2 text-[15px] text-ink-muted">
                编辑手工挑选的 {editorPicks.length} 个作品，顺序可在后台调整
              </p>
            </div>
            <Link href="/apps" className="text-link text-[14px]">
              浏览全部 →
            </Link>
          </div>
          <div className="mt-8 grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {editorPicks.map((app) => (
              <AppCard key={app.id} app={app} showUpdatedAt />
            ))}
          </div>
        </section>
      ) : null}

      {/* 最近发布：淡蓝渐变通栏，白卡嵌入 */}
      <section className="section-tint py-16 sm:py-20">
        <div className="page-shell">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="section-title text-ink">最近发布</h2>
              <p className="mt-2 text-[15px] text-ink-muted">
                共 {apps.length} 个作品 · 按新版本发布时间排序，编辑资料不会改变顺序
              </p>
            </div>
            <Link href="/apps" className="text-link text-[14px]">
              查看全部 →
            </Link>
          </div>

          {featured.length === 0 ? (
            <div className="mt-6 rounded-[18px] border border-dashed border-hairline bg-white px-6 py-16 text-center">
              <p className="text-[17px] font-medium text-ink">还没有发布应用</p>
              <p className="mt-2 text-[14px] text-ink-muted">登录控制台上传第一个应用后，这里会自动展示</p>
              <Link href="/login" className="btn-primary mt-6">
                进入控制台
              </Link>
            </div>
          ) : (
            <div className="mt-8 grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((app) => (
                <AppCard key={app.id} app={app} showUpdatedAt />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 平台能力：淡蓝极光底上的白色卡片 */}
      <section className="section-tint py-16 sm:py-20">
        <div className="page-shell">
          <div className="max-w-2xl">
            <h2 className="section-title text-ink">为分发而生的基础设施</h2>
            <p className="mt-3 text-[15px] leading-7 text-ink-muted sm:text-[17px]">
              从上传解析到客户端更新，一条链路覆盖个人开发者与小团队最常见的分发需求。
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => (
              <div key={item.title} className="rounded-[18px] border border-hairline bg-white p-6">
                <span className="grid size-10 place-items-center rounded-[11px] bg-brand-soft text-brand">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d={item.path} />
                  </svg>
                </span>
                <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-ink">{item.title}</h3>
                <p className="mt-2 text-[13px] leading-6 text-ink-muted">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 三步接入：深空极光通栏 */}
      <section className="aurora-cta py-16 sm:py-20">
        <div className="page-shell grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-white sm:text-[40px]">
              三步接入
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-7 text-white/70 sm:text-[17px]">
              控制台完成发布，客户端只需一次 GET 请求即可获得更新信息。
            </p>
            <Link href="/docs" className="btn-on-dark mt-8">
              阅读完整接入文档
            </Link>
          </div>

          <ol className="grid gap-0">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-5 border-t border-white/15 py-5 first:border-0 first:pt-0 last:pb-0"
              >
                <span className="text-[13px] leading-6 font-medium text-white/40 tabular-nums">
                  0{index + 1}
                </span>
                <div>
                  <p className="text-[17px] font-semibold tracking-[-0.01em] text-white">{step.title}</p>
                  <p className="mt-1.5 text-[13px] leading-6 text-white/70">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 联系我们 */}
      <section className="page-shell py-16 sm:py-20">
        <div className="grid gap-8 border-t border-hairline pt-12 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="text-[11px] font-medium tracking-[0.16em] text-brand uppercase">联系我们</p>
            <h2 className="mt-3 text-[24px] font-semibold tracking-[-0.018em] text-ink sm:text-[34px]">
              有问题、建议或合作？
            </h2>
            <p className="mt-3 max-w-xl text-[15px] leading-7 text-ink-muted">
              应用收录、账号申请、接入问题或功能建议，都可以直接发邮件，我们会尽快回复。
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
            <a href={`mailto:${CONTACT_EMAIL}`} className="btn-primary w-full sm:w-auto">
              发邮件给我们
            </a>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-center font-mono text-[12px] text-ink-muted transition hover:text-brand sm:text-left"
            >
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </section>

      {/* 底部行动区：深空极光收尾 */}
      <section className="aurora-cta py-20 text-center">
        <div className="page-shell">
          <h2 className="mx-auto max-w-2xl text-[30px] leading-tight font-semibold tracking-[-0.022em] text-white sm:text-[44px]">
            开始管理自己的应用分发
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-white/70 sm:text-[17px]">
            管理员与开发者使用同一登录入口，登录后按账号角色进入对应控制台。
          </p>
          <p className="mx-auto mt-2 text-[12px] text-white/50">
            自托管部署 · 应用与数据都存放在自己的服务器
          </p>
          <div className="btn-group mx-auto mt-9 max-w-md">
            <Link href="/login" className="btn-light">
              登录控制台
            </Link>
            <Link href="/docs" className="btn-on-dark">
              查看接入文档
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 首页骨架屏。
 * @returns 占位结构
 */
function HomeSkeleton() {
  return (
    <div className="page-shell flex flex-1 animate-pulse flex-col pt-16">
      <div className="h-4 w-40 rounded-full bg-black/[0.05]" />
      <div className="mt-6 h-28 w-full max-w-2xl rounded-[18px] bg-black/[0.05]" />
      <div className="mt-10 grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 rounded-[18px] bg-black/[0.04]" />
        ))}
      </div>
    </div>
  );
}

/**
 * 宣传首页。
 * @returns 页面内容
 */
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
