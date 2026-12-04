# 应用仓库 Web 端改版 v8 · 实施交接文档

> 版本：2026-12-04
> 适用范围：公开宣传首页、管理后台、开发者门户
> 设计事实源：`design/revamp-v8/index.html`、`design/revamp-v8/console.html`、`design/revamp-v8/review-report.html`、`DESIGN.md`
> 本文档把「计划、步骤、后续」合并为一份，可直接交给执行 AI 使用。

---

## 0. 给执行 AI 的开场指令（可原样粘贴）

```text
你是本项目的实施工程师。请先完整阅读 docs/AppStore/WEB_REVAMP_V8_IMPLEMENTATION.md，
再阅读 design/revamp-v8/index.html、console.html、review-report.html 与 DESIGN.md。
按第 7 节的阶段顺序执行，每完成一个 Step 就运行对应验证命令并本地提交（中文 Conventional Commit），
不要 push。不要复制设计稿里的演示 JS（console.js / site.js）到生产代码，
不要把设计稿里的假数据写死到页面。遇到与本文档冲突的现状代码，以本文档的目标 IA 为准，
并在提交说明里记录差异。
```

---

## 1. 目标与范围

### 1.1 目标

1. 首页从「展示已发布应用」改为「宣传介绍页」：回答三个问题——是什么、如何接入、能实现什么。
2. 管理后台从 13 个一级菜单收敛到 10 个，开发者门户从 8 个收敛到 7 个；一个域一个入口，动作进页面，统计与日志用页签承载。
3. 全站视觉切到 Claude 设计语言：奶油画布、珊瑚主色、深色产品面、衬线标题、8px 按钮 / 12px 卡片。
4. 首页与后台都使用真实数据与现有接口，不新增数据库表、不改变统计口径、不改变鉴权边界。

### 1.2 范围内

- `src/app/(public)/page.tsx` 首页整体重做。
- `src/app/admin/(dashboard)/**` 管理后台信息架构与页面组织。
- `src/app/developer/(dashboard)/**` 开发者门户信息架构与页面组织。
- `src/components/console/**` 后台外壳与导航。
- `src/components/marketing/**` 新增首页专用组件。
- `src/app/globals.css` 增加 Claude 主题令牌与作用域。
- `next.config.ts` 或旧路由页面中的兼容重定向。

### 1.3 范围外（本期不做）

- `/apps`、`/apps/[slug]`、`/docs`、`/login`、`/register` 的结构重做（只做回归验证，不破坏）。
- 数据库 Schema 变更、统计聚合逻辑变更、接口协议变更。
- 后台「管理员 / 开发者」角色切换（设计稿里的切换按钮仅用于演示，生产环境是两套独立登录域）。
- 命令面板、批量操作、CSV 导出等增强项放到第 4 阶段（见第 10 节）。
- 引入外部字体（CSP 只允许 `'self'`，禁止 Google Fonts）。

### 1.4 成功标准（摘要）

- 首页源码中不再出现应用卡片列表、应用数量统计、下载总量统计。
- 管理后台一级菜单恰好 10 项，开发者门户恰好 7 项。
- 登录后默认落到概览页；任一功能从登录起 ≤ 2 次点击可达。
- 旧链接 `/admin/stats`、`/admin/traffic`、`/admin/developers`、`/admin/registration`、`/admin/logs`、`/admin/changelog`、`/developer/changelog` 全部可访问且带参数跳转，不出现 404。
- 桌面 1440px、平板 1024px、移动 390px 无页面级横向溢出。
- `npm run typecheck`、`npm run lint`、`npm run test`、`npm run build` 全部通过。

---

## 2. 现状基线

### 2.1 技术栈

| 项 | 现状 |
| --- | --- |
| 框架 | Next.js 16 App Router（`src/app`） |
| 样式 | Tailwind CSS v4 + `src/app/globals.css` 的 `@theme` 令牌 |
| 组件 | 服务端组件为主，交互组件用 `"use client"` |
| 数据 | Prisma + `src/server/services/*` |
| 测试 | Vitest |
| 构建 | `npm run build`（prebuild 自动 `prisma generate`） |

### 2.2 当前首页问题

`src/app/(public)/page.tsx` 目前：

- 读取 `listPublicApps({ sort: "recent" })`，把全部已发布应用渲染为「最近发布」卡片网格。
- 首屏统计「应用 / 累计下载 / 分区 / 已发布」。
- 使用深空极光 + 玻璃拟态（`.hero-glass`、`.aurora-cta`、`.glass`）。
- Hero 标题用 `<br />` 强制两行。

这些内容与「首页只做宣传介绍」的目标冲突，需整体替换。

### 2.3 当前后台菜单

管理后台 `src/app/admin/(dashboard)/layout.tsx` 共 13 项：

应用管理、新建应用、分区管理、开发账号、注册管理、数据统计、流量统计、推荐位管理、公告管理、成就管理、操作日志、更新日志、系统设置。

开发者门户 `src/app/developer/(dashboard)/layout.tsx` 共 8 项：

我的应用、新建应用、数据统计、我的成就、操作日志、更新日志、接入文档、账号设置。

### 2.4 现有可复用组件

| 能力 | 组件 / 服务 |
| --- | --- |
| 后台外壳 | `src/components/console/console-shell.tsx` |
| 后台导航 | `src/components/console/console-nav.tsx` |
| 应用管理 | `src/app/admin/(dashboard)/apps/page.tsx`、`app-form.tsx`、`publish-wizard.tsx` |
| 数据分析 | `src/components/analytics/analytics-dashboard.tsx`、`getAnalyticsOverview()` |
| 流量统计 | `src/app/admin/(dashboard)/traffic/page.tsx`、`getTrafficStats()` |
| 版本洞察 | `getVersionInsights()`（`device-version.service.ts`） |
| 开发者管理 | `src/components/admin/developers-manager.tsx` |
| 注册与邀请码 | `registration-mode-form.tsx`、`invite-code-manager.tsx` |
| 审计日志 | `src/components/audit-log-list.tsx`、`listAuditLogs()` |
| 更新日志 | `src/components/changelog-view.tsx` |
| API Key | `src/components/developer/api-key-manager.tsx` |
| 站点设置 | `getSiteSettings()` |
| 存储诊断 | `getServerDiagnostics()`（`system-info.service.ts`） |

---

## 3. 设计规范

### 3.1 设计令牌

| Token | 值 | 用途 |
| --- | --- | --- |
| `--claude-canvas` | `#faf9f5` | 页面底色、导航、浅色按钮底 |
| `--claude-soft` | `#f5f0e8` | 次级底色、侧栏 |
| `--claude-card` | `#efe9de` | 卡片面 |
| `--claude-strong` | `#e8e0d2` | 选中态、强调面 |
| `--claude-ink` | `#141413` | 主文字、标题 |
| `--claude-body` | `#3d3d3a` | 正文 |
| `--claude-muted` | `#6c6a64` | 次要文字 |
| `--claude-muted-soft` | `#8e8b82` | 说明文字、占位 |
| `--claude-hair` | `#e6dfd8` | 发丝线 |
| `--claude-hair-soft` | `#ebe6df` | 更浅分隔线 |
| `--claude-coral` | `#cc785c` | 主按钮、关键强调 |
| `--claude-coral-active` | `#a9583e` | 按压态、深色底上的强调 |
| `--claude-dark` | `#181715` | 深色产品面、代码窗、页脚 |
| `--claude-dark-soft` | `#1f1e1b` | 深色面内层 |
| `--claude-dark-elev` | `#252320` | 深色面浮层 |
| `--claude-on-dark` | `#faf9f5` | 深色面主文字 |
| `--claude-on-dark-soft` | `#a09d96` | 深色面次要文字 |
| `--claude-teal` | `#5db8a6` | 成功 / 代码字符串 |
| `--claude-amber` | `#e8a55a` | 警告 / 代码键名 |
| `--claude-green` | `#5db872` | 在线状态 |
| `--claude-red` | `#c64545` | 错误 |

### 3.2 字体

| 层级 | 字体栈 | 说明 |
| --- | --- | --- |
| 标题 | `"Cormorant Garamond", "Tiempos Headline", "Songti SC", "Noto Serif SC", "Source Han Serif SC", SimSun, serif` | 不加载外部字体；Windows 上回落到宋体，保持衬线气质 |
| 正文 | 现有 `--font-sans`（SF Pro / 苹方 / 微软雅黑） | 不变 |
| 代码 | 现有 `--font-mono` | 不变 |

字号建议：

- 首页 H1：`clamp(40px, 5.4vw, 66px)`，`line-height: 1.08`，`letter-spacing: -1.2px`。
- 首页 H2：`clamp(32px, 4.2vw, 48px)`，`line-height: 1.12`，`letter-spacing: -.5px`。
- 区块引导文：15–17px，行高 1.6。
- 后台页标题：30–34px 衬线；面板标题 14–15px 无衬线。

### 3.3 圆角、间距、动效

- 按钮 8px；卡片 12px；深色舞台 18px；标签胶囊 999px。
- 区块纵向间距：桌面 96px，移动 64px；内容最大宽 1200px，首页舞台最大 1320px。
- 动效只保留按压与底色变化，时长 140ms，缓动 `cubic-bezier(.4,0,.2,1)`；不做入场动画、不做悬停位移。
- `prefers-reduced-motion: reduce` 下全部过渡降为 0.01ms。

### 3.4 主题落地策略（重要）

本期只给「首页」与「后台」套 Claude 主题，`/apps`、`/docs`、详情、登录页保持现有外观，避免一次性全站换肤造成回归。落地方式：

1. 在 `src/app/globals.css` 的 `:root` 增加 `--claude-*` 原始令牌。
2. 新增 `.theme-claude` 作用域，把现有语义变量映射到 Claude 值：

```css
.theme-claude {
  --background: var(--claude-canvas);
  --foreground: var(--claude-ink);
  --surface: var(--claude-card);
  --surface-muted: var(--claude-soft);
  --hairline: var(--claude-hair);
  --divider-soft: var(--claude-hair-soft);
  --ink-muted: var(--claude-body);
  --ink-faint: var(--claude-muted);

  --color-canvas: var(--claude-canvas);
  --color-parchment: var(--claude-soft);
  --color-pearl: var(--claude-canvas);
  --color-tile: var(--claude-dark);
  --color-ink: var(--claude-ink);
  --color-ink-muted: var(--claude-body);

  --color-brand: var(--claude-coral);
  --color-brand-deep: var(--claude-coral-active);
  --color-brand-soft: #f4e6df;

  --color-hairline: var(--claude-hair);
  --radius-card: 12px;
  --radius-utility: 8px;
}
```

3. 后台：`console-shell.tsx` 根节点加 `theme-claude`。
4. 首页：把首页移到新的 `(marketing)` 路由组，在 `(marketing)/layout.tsx` 根节点加 `theme-claude`，并使用新的营销页头/页脚。
5. 在 `.theme-claude` 内把现有玻璃面改为实心面，避免后台面板继续走 `backdrop-filter`：

```css
.theme-claude .glass,
.theme-claude .surface,
.theme-claude .card-apple,
.theme-claude .table-shell {
  background-color: var(--claude-canvas);
  background-image: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: inset 0 0 0 1px var(--claude-hair);
}
```

6. `.theme-claude` 的根容器要自己铺底色（`background: var(--claude-canvas)`），因为 `body` 仍是旧极光画布；后台外壳与营销布局都要覆盖整屏。

> Tailwind v4 的工具类通过 `var(--color-*)` 取值，因此在 `.theme-claude` 内覆盖变量即可让子元素生效；不需要改工具类名。

### 3.5 首页专用样式文件

新增 `src/app/(marketing)/marketing.css`，只放难以用工具类表达的重复构件（舞台、应用卡、深色代码窗、等高网格），类名统一 `mk-` 前缀，避免与全站冲突。示例：

```css
.mk-stage { display: grid; grid-template-columns: 1.16fr .84fr; min-height: 436px; }
.mk-stage > * { min-width: 0; display: flex; flex-direction: column; }
.mk-stage__foot { margin-top: auto; }
@media (max-width: 820px) {
  .mk-stage { grid-template-columns: 1fr; min-height: 0; }
}
```

**等高规则**：所有卡片网格使用 `grid` 默认 `align-items: stretch`，卡片加 `height: 100%`；不要用 `items-start`。两栏面板（接入带、对比区）必须 `align-items: stretch`，内部用 `flex-direction: column` + `margin-top: auto` 把脚注压到底部。

### 3.6 可访问性

- 装饰性产品舞台加 `aria-hidden="true"`。
- 代码页签：`role="tablist"` + `aria-selected` + `panel hidden`；键盘可切换。
- FAQ 不做折叠，直接渲染标题与答案，保持 `h3` 层级。
- 焦点环统一 2px 珊瑚色、偏移 2px。
- 对比度决策：`#cc785c` 底 + 白字约为 3.4:1，未达 AA 小字标准。落地时按钮文字用 14px/500 时，底色改用 `--claude-coral-active`（#a9583e）或把文字增大到 18px/600；该决策记录在提交说明里。

---

## 4. 首页改造规格

### 4.1 信息架构（从上到下）

| # | 区块 | 作用 | 数据 |
| --- | --- | --- | --- |
| 1 | 顶部导航 | 锚点导航 + 浏览应用 + 登录 | 站点名、会话 |
| 2 | Hero | 一句话定位 + 宽幅产品舞台 | 客户端应用（下载链接） |
| 3 | 01 是什么 | 三张卡讲清定位 | 静态 |
| 4 | 02 接入 | 深色带 + 三步 + 代码页签 | 静态代码样例 |
| 5 | 03 能力 | 六项能力网格 | 静态 |
| 6 | 04 对比 | 左文右表 | 静态 |
| 7 | 05 问答 | 双列问答，不折叠 | 静态 |
| 8 | 下载行动区 | 珊瑚色大卡 | 客户端应用 |
| 9 | 页脚 | 品牌、链接、联系方式 | 站点名 |

**删除**：最近发布、应用统计、`AppCard` 列表、`listPublicApps` 的列表渲染。

### 4.2 顶部导航

- 左侧：尖刺标记 + 「应用仓库」。
- 中间：是什么 `#what`、能力 `#features`、接入 `#integrate`、对比 `#compare`、问答 `#faq`。
- 右侧：「浏览应用」文本链接 → `/apps`；「登录控制台」主按钮 → 登录后跳转（管理员 `/admin`，开发者 `/developer`，未登录 `/login`）。
- 桌面高度 64px，背景奶油画布，底部 1px 发丝线；移动端隐藏中间链接，保留品牌与登录按钮。
- 实现：新组件 `marketing-header.tsx`，不要复用现有的玻璃胶囊 `site-header.tsx`（后者继续服务 `/apps` 等页面）。

### 4.3 Hero

文案（定稿）：

- eyebrow：`自托管应用分发`
- H1：`一个仓库，装下所有应用版本。`（「所有应用版本」用珊瑚斜体强调；禁止 `<br>`）
- 副标题：`安装包、历史版本与更新通道都留在自己的服务器，客户端一次请求完成更新检查。`
- 主按钮：`下载 Android 客户端` → 客户端详情/下载地址
- 次按钮：`阅读接入文档` → `/docs`
- meta：`无需 SDK · 签名下载 · 支持增量更新`

布局：

- 文案居中，最大宽 960px；桌面 H1 强制单行（`white-space: nowrap` 仅在 ≥900px 生效），窄屏自然换行。
- 下方「大屏舞台」：最大宽 1320px，深色圆角 18px，带一层珊瑚径向光晕（`radial-gradient` 伪元素），外阴影克制。
- 舞台顶栏：三个圆点 + 地址胶囊 `apps.01iot.top` + 右侧状态 `已连接 · 3 个可用更新`（绿点）。
- 舞台主体两栏：左产品预览，右代码响应，**左右等高**。
  - 左：应用仓库标题 + `3 个更新` 珊瑚标签 + 页签「更新 / 排行 / 分类 / 我的」；六个应用卡（应用仓库、笔记同步、作品集、密钥管理、相册备份、日程），每卡含图标、名称、版本/体积、动作；底部一条「正在更新 应用仓库 62%」进度条；脚注「3,906 台设备在线 / 最近同步 2 分钟前」。
  - 右：`GET /api/update/check` + `200 OK`；JSON 响应（`hasUpdate`、`appName`、`versionName`、`versionCode`、`force`、`size`、`sha256`、`changelog`、`downloadUrl`）；脚注「128 ms · 下载地址 30 分钟有效 / application/json」。
  - 代码配色：键名 amber、字符串 teal、数字暖褐、正文 `--claude-on-dark-soft`。
- 移动端 ≤640px：舞台单列，产品区只保留前 4 个应用卡，代码区在下方；页签隐藏。

### 4.4 01 / 是什么

- eyebrow：`01 / 是什么`
- H2：`不是应用市场，是一条完整的分发链路。`
- 引导：`从安装包上传、版本发布，到客户端的更新检查与签名下载，全部由自己掌握。`
- 三卡（奶油底、12px 圆角、32px 内边距、编号珊瑚衬线）：
  1. `自托管仓库`：应用信息、安装包、图标与截图存放在自己的磁盘。版本独立推进，历史版本随时回滚。
  2. `更新通道`：客户端启动时请求一次，拿到新版本、更新日志与带签名的下载地址，按 SHA-256 校验。
  3. `分权控制台`：管理员与开发者共用登录入口，按角色进入各自控制台；私有应用不进公开列表。

### 4.5 02 / 接入

- 深色通栏（`--claude-dark`），左右两栏等高。
- 左：
  - eyebrow `02 / 接入`
  - H2 `控制台完成发布，客户端只加一个请求。`
  - 引导 `不引入 SDK，也不改动构建流程。更新检查是标准 HTTP 接口，任何能发请求的客户端都能接入。`
  - 三步：`01 上传安装包`、`02 确认并发布`、`03 客户端请求`，每步一句说明。
- 右：代码窗，页签 `cURL / Kotlin / Flutter` + 右上「复制」。
  - 三个面板都要有足够行数填满面板高度（请求 + 响应/解析 + 下载校验）。
  - 底部：`下载地址默认 30 分钟有效` + `完整字段说明 → /docs`。
- 交互：复用/改造现有 `src/components/code-tabs.tsx` 的复制逻辑；复制失败时回退 `textarea`。
- 代码内容使用设计稿里的三段示例，不要写死真实域名以外的环境值。

### 4.6 03 / 能力

- H2：`每一项都能单独使用。`
- 引导：`覆盖从上传解析到客户端更新的完整链路，按需要取用。`
- 六个卡片（3 列 → 2 列 → 1 列）：上传即解析、版本与回滚、更新检查接口、一站式同步、私有分发、数据与洞察。
- 每卡：标题 + 右上角小标签（发布 / 版本 / 接口 / 客户端 / 权限 / 数据）+ 一句说明。
- 卡片等高，使用 `height: 100%`。

### 4.7 04 / 对比

- 左文右表，两栏等高。
- H2：`什么时候适合自建。`
- 两段引导：`应用只发给固定用户、内部团队或自己的多台设备时，自建仓库通常比第三方市场更省事。` / `不需要上架审核，也不需要把设备数据交给平台。`
- 表格列：`维度 / 第三方应用市场 / 应用仓库`；五行：上架流程、数据归属、更新通道、私有分发、安装包托管。
- 移动端：表格允许横向滚动，但不得撑破页面（外层 `overflow-x: auto` + `min-width: 0`）。

### 4.8 05 / 问答

- H2：`接入前常被问到的。`
- 双列，六条，**不做折叠**：
  1. 接入需要引入 SDK 吗？
  2. 下载链接会过期吗？
  3. 安装包存放在哪里？
  4. 私有应用怎么分发？
  5. 能统计安装与设备吗？
  6. 支持脚本或流水线发布吗？
- 答案直接使用设计稿文案；每条顶部 1px 发丝线，行高对齐。

### 4.9 下载行动区

- 珊瑚色大卡（`--claude-coral`），左文右按钮。
- H2：`下载 Android 客户端`
- 说明：`在手机上浏览、安装与更新；已安装的应用直接显示「打开」。客户端自身也通过同一套通道升级。`
- meta：`Android 8.0 及以上` / `增量更新与断点续传` / `安装包由应用仓库统一分发`
- 按钮：`获取最新版本` → 客户端应用；`安装说明` → `/docs`。

### 4.10 页脚

- 深色面。
- 品牌列：尖刺 + 应用仓库 + 一句介绍。
- 产品：是什么 / 能力 / 接入；资源：接入文档 / 浏览应用 / 登录控制台；联系：`service@01iot.top` / 常见问题。
- 底部：`© 2026 应用仓库` / `自托管 · 应用分发与更新通道`。

### 4.11 数据接入规则

- 页面仍可读取 `getSiteSettings()` 获取站点名（导航与页脚）。
- 客户端下载入口：复用当前首页的 `clientApp` 选取逻辑（包名 `com.appstore.appstore_client`，兜底 slug `appstore-client`），**只用于生成下载链接与版本号，不渲染应用列表**。
- 若要彻底去掉 `listPublicApps`：在 `app.service.ts` 新增 `getPublicClientApp()`，按包名/slug 查单条公开应用，返回最小 DTO；本步骤可选，但必须保证首页不遍历全部应用。
- 保留 `PageViewTracker`，首页 PV 统计不丢。
- 首页可以是动态渲染（读取设置），保留 `Suspense` 骨架；不要为了静态化而把数据写死。

### 4.12 首页验收

- 源码中不再出现 `AppCard`、`listPublicApps(` 的列表渲染，也不再输出「应用总数 / 累计下载」等统计块。
- 桌面 1440：H1 单行；舞台左右高度相等；三卡、六卡、问答行高一致。
- 移动 390：无横向溢出；舞台单列；四张应用卡；代码块可横向滚动。
- 复制按钮可用；三个代码页签可切换；锚点滚动有 64px 顶部偏移（`scroll-margin-top`）。

---

## 5. 后台改造规格

### 5.1 目标信息架构

#### 管理后台（10 项）

| 分组 | 菜单 | 路由 | 说明 |
| --- | --- | --- | --- |
| 工作台 | 概览 | `/admin` | 新增，默认落地页 |
| 应用 | 应用管理 | `/admin/apps` | 保留；新建应用改为页内按钮 |
| 应用 | 分区管理 | `/admin/sections` | 保留 |
| 账号 | 账号管理 | `/admin/accounts` | 合并开发账号 + 注册管理 |
| 数据 | 数据中心 | `/admin/data` | 合并数据统计 + 流量统计 |
| 运营 | 推荐位 | `/admin/recommendations` | 标签由「推荐位管理」缩短 |
| 运营 | 公告 | `/admin/announcements` | 标签缩短 |
| 运营 | 成就 | `/admin/achievements` | 标签缩短 |
| 系统 | 日志中心 | `/admin/logs` | 合并操作日志 + 更新日志 |
| 系统 | 系统设置 | `/admin/settings` | 保留 |

#### 开发者门户（7 项）

| 分组 | 菜单 | 路由 | 说明 |
| --- | --- | --- | --- |
| 工作台 | 概览 | `/developer` | 新增，默认落地页 |
| 应用 | 我的应用 | `/developer/apps` | 保留；新建应用入页 |
| 数据 | 数据统计 | `/developer/analytics` | 保留 |
| 数据 | 我的成就 | `/developer/achievements` | 保留 |
| 资源 | 接入文档 | `/developer/docs` | 顶部固定 API Key 卡（签发/复制/吊销） |
| 资源 | 操作日志 | `/developer/logs` | 页签：操作 / 更新 |
| 资源 | 账号设置 | `/developer/settings` | 移除 API Key 区块，只留账号资料与改密 |

> `design/revamp-v8/console.html` 的开发者侧栏仍显示「更新日志」独立项，是为了演示；以实现 7 项目标为准，把更新日志并入操作日志页签。

### 5.2 路由与重定向

| 旧路由 | 新目标 | 处理 |
| --- | --- | --- |
| `/admin/stats` | `/admin/data?tab=visits` | 保留薄页面，读取 `searchParams` 后 `redirect()`，合并原参数 |
| `/admin/traffic` | `/admin/data?tab=traffic` | 同上 |
| `/admin/developers` | `/admin/accounts?tab=developers` | 同上 |
| `/admin/registration` | `/admin/accounts?tab=registration` | 同上 |
| `/admin/logs` | 保持 `/admin/logs?tab=audit` | 页面升级为页签，默认审计 |
| `/admin/changelog` | `/admin/logs?tab=changelog` | 薄页面重定向 |
| `/admin/apps/new` | 保留 | 路由保留，仅从菜单移除 |
| `/developer/changelog` | `/developer/logs?tab=changelog` | 薄页面重定向 |
| `/developer/apps/new` | 保留 | 路由保留，仅从菜单移除 |

重定向实现建议（保留 query 参数）：

```ts
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/server/http/guards";

export default async function LegacyStatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab") continue;
    if (Array.isArray(value)) value.forEach((item) => qs.append(key, item));
    else if (value != null) qs.set(key, value);
  }
  qs.set("tab", "visits");
  redirect(`/admin/data?${qs.toString()}`);
}
```

> 注意：Next.js 的 `redirect()` 在服务端组件中默认 307（临时），对书签足够；不要用 301 缓存，避免后续再调整。

### 5.3 概览页（`/admin`）

结构与设计稿 `#page-overview` 一致：

1. 问候标题：`晚上好，管理员`（按时间可换「早上好 / 下午好」）+ 一句摘要（待发布草稿、版本淘汰建议、近 7 天下载变化）。
2. 四指标行：应用总数、今日下载、近 30 天活跃设备、存储占用。
   - 数据：`getAdminStats()`、`getAnalyticsOverview()`、`getServerDiagnostics()`。
   - 存储：`storageTotalBytes` / `disk.usagePercent`，显示 `6.4 GB` 与「磁盘 68%」。
3. 待处理面板（左 1.35fr）+ 最近活动（右 .85fr），等高：
   - 待处理：草稿超 24 小时未发布、旧版本淘汰建议、邀请码到期。数据来自 `listAdminApps()` / `pruneReleases` 建议规则 / `countInviteCodes()`。
   - 最近活动：`listAuditLogs({ pageSize: 4 })`。
4. 近 7 天下载深色图表卡：`getAnalyticsOverview({ days: 7 })` 的 `daily` 数据，柱状图；右侧 7/30/90 天切换（链接或客户端状态）。
5. 快捷操作：新建应用（主按钮）、导出周报（次按钮，可先不做导出逻辑，按钮置灰或隐藏）。

> 概览只做聚合展示，不新增接口；所有数字必须来自现有 service。若某指标暂时拿不到，显示 `—` 并在提交说明中记录，不要造假数据。

### 5.4 应用管理（`/admin/apps`）

- 页头：标题「应用管理」+ 说明 + 右上「批量归档」（第 4 阶段）+「新建应用」主按钮 → `/admin/apps/new`。
- 筛选页签：全部 / 公开 / 私有 / 草稿（使用现有筛选能力，URL 参数保持）。
- 工具条：搜索、分区筛选、排序、总数。
- 主表格（列表形态）：勾选框、应用（图标 + 名称 + 包名）、分区、当前版本、可见性、下载、更新时间、更多。
- 设计稿为表格形态；现有页面若为卡片网格，本期改为表格优先（宽屏），移动端允许横向滚动或卡片降级。
- 空态：`还没有应用` + 新建应用按钮。
- 权限：管理员可见全部；开发者只能看到自己的应用（沿用现有 service 过滤）。

### 5.5 数据中心（`/admin/data`）

- 页头：标题「数据中心」+ 说明 + 右侧「近 30 天」「全部应用」「导出 CSV（第 4 阶段）」。
- 页签：`访问` / `下载与安装` / `流量`，通过 `?tab=` 保持刷新与分享。
- 筛选：时间范围与应用筛选提到页头，三个页签共用，切换页签不丢条件。
- 指标行：PV、UV、下载次数、首次安装/更新（`AnalyticsOverview.totals`）。
- 内容：
  - 访问：复用 `AnalyticsDashboard` 的访问部分（趋势、来源、设备、版本分布）。
  - 下载与安装：下载趋势、安装构成、应用排行（现有 stats 页区块）。
  - 流量：复用 `getTrafficStats()` + 现有 `TrafficChart` 与字节统计。
- 不改变任何聚合逻辑与时间口径；只是把两个页面的区块放进同一页的页签。

### 5.6 账号管理（`/admin/accounts`）

- 页头：标题「账号管理」+ 说明。
- 页签：`开发者` / `注册与邀请码`。
- 开发者页签：复用 `developers-manager.tsx`（创建、启停、重置密码）。
- 注册页签：复用 `registration-mode-form.tsx` + `invite-code-manager.tsx`。
- 原「开发账号」「注册管理」路由改为重定向。

### 5.7 日志中心（`/admin/logs`）

- 页头：标题「日志中心」+ 说明。
- 页签：`操作日志` / `更新日志`，默认 `audit`。
- 操作日志：复用 `AuditLogList` + `listAuditLogs()`；筛选栏放在页签下方。
- 更新日志：复用 `ChangelogView`；只读，不提供编辑动作。
- `/admin/changelog` 重定向到 `?tab=changelog`。

### 5.8 开发者门户

- `/developer` 概览：
  - 指标：我的应用数、累计下载、近 30 天安装设备、待处理（草稿/被拒/版本建议）。
  - 最近活动：仅当前开发者的审计记录。
  - 我的应用快捷入口。
  - 数据来源：`listAppsByDeveloper()`、`getAnalyticsOverview({ appId })`、`listAuditLogs({ actor: "dev:" + username })`。
- `/developer/docs`：页面顶部固定 API Key 卡（`api-key-manager.tsx`），下方是接入文档；从 `settings` 移除 API Key 区块。
- `/developer/logs`：页签 `操作` / `更新`；`/developer/changelog` 重定向到 `?tab=changelog`。
- `/developer/settings`：只保留账号资料、改密等；移除 API Key。
- 开发者导航 7 项，见 5.1。

### 5.9 后台外壳与导航

- `console-shell.tsx`：
  - 根节点加 `theme-claude`。
  - 侧栏改为 248px 奶油底、1px 发丝线；品牌区保留。
  - 导航改为文本项（可保留 16px 图标，但设计稿为纯文本；建议保留图标以不降低可扫描性，二者取其一并全站一致）。
  - 选中态：`--claude-strong` 底 + 主文字，8px 圆角。
  - 顶栏：面包屑 + 浏览应用 + 用户名/角色 + 退出。
- `console-nav.tsx`：分组标题小号大写、38px 文本列对齐；移动端横向滚动或抽屉（抽屉放第 4 阶段）。
- 移除「新建应用」一级菜单；两个门户的应用页右上角保留主按钮。
- 登录后跳转：
  - 管理员 → `/admin`；开发者 → `/developer`。
  - 同步修改 `site-header.tsx` 的 `consoleHref` 与登录表单/会话重定向中的 `/admin/apps`、`/developer/apps`。
- 命令面板（⌘K）放第 4 阶段；本期不做。

### 5.10 权限与安全（不可回归）

- 菜单合并只改展示与路由，不改 API 鉴权：`/api/admin/**` 仍要求管理员，`/api/dev/**` 仍要求开发者本人。
- 重定向页面必须先执行 `requireAdminPage()` / `requireDeveloperPage()`，避免未登录用户通过重定向探测页面。
- 不要实现设计稿里的「管理后台 / 开发者」切换按钮；生产环境是两套登录域。
- 按应用归属过滤的逻辑保持不变；开发者不得通过新概览页看到他人数据。
- 所有新页面复用现有 guard，不新增公开数据接口。

### 5.11 状态与空态

每个新页面必须具备：

- 加载骨架（`Suspense`），与现有 stats 页一致。
- 空态：没有数据时给出下一步动作（新建应用、去发布、查看文档）。
- 错误态：service 抛错时由现有 `error.tsx` 承接；页面内局部失败（如公告）可降级为空数组。
- 移动端：表格横向滚动容器加 `min-w-0`，避免撑破页面。

---

## 6. 文件级改造清单

### 6.1 新增

```text
src/app/(marketing)/layout.tsx
src/app/(marketing)/page.tsx
src/app/(marketing)/marketing.css
src/components/marketing/marketing-header.tsx
src/components/marketing/marketing-footer.tsx
src/components/marketing/hero-stage.tsx
src/components/marketing/section-heading.tsx
src/components/marketing/code-showcase.tsx
src/components/marketing/faq-list.tsx
src/app/admin/(dashboard)/page.tsx                 # 概览
src/app/admin/(dashboard)/accounts/page.tsx        # 账号管理
src/app/admin/(dashboard)/data/page.tsx            # 数据中心
src/components/admin/accounts-tabs.tsx             # 可选，服务端页签也可
src/components/admin/data-tabs.tsx                 # 可选
src/components/admin/logs-tabs.tsx                 # 可选
src/app/developer/(dashboard)/page.tsx             # 概览
src/components/console/console-page-header.tsx     # 后台页头（可选）
```

### 6.2 修改

```text
src/app/globals.css                                # 增加 Claude 令牌与 .theme-claude
src/components/console/console-shell.tsx           # theme-claude、侧栏样式、跳转
src/components/console/console-nav.tsx             # 分组、文本导航、选中态
src/app/admin/(dashboard)/layout.tsx               # 10 项菜单
src/app/developer/(dashboard)/layout.tsx           # 7 项菜单
src/app/admin/(dashboard)/apps/page.tsx            # 新建应用按钮、表格视图
src/app/admin/(dashboard)/logs/page.tsx            # 页签
src/app/developer/(dashboard)/docs/page.tsx        # 顶部 API Key 卡
src/app/developer/(dashboard)/settings/page.tsx    # 移除 API Key
src/app/(public)/page.tsx                          # 删除或改为重定向到新首页（见下）
src/components/site-header.tsx                     # consoleHref 改为 /admin、/developer
src/server/services/app.service.ts                 # 可选：getPublicClientApp()
```

### 6.3 旧页面改为重定向（不要直接删，保留兼容）

```text
src/app/admin/(dashboard)/stats/page.tsx
src/app/admin/(dashboard)/traffic/page.tsx
src/app/admin/(dashboard)/developers/page.tsx
src/app/admin/(dashboard)/registration/page.tsx
src/app/admin/(dashboard)/changelog/page.tsx
src/app/developer/(dashboard)/changelog/page.tsx
```

> `/admin/logs` 不重定向，直接升级为页签页。

### 6.4 首页路由迁移

当前首页在 `src/app/(public)/page.tsx`，而 `(public)/layout.tsx` 带旧玻璃导航与页脚。为让首页使用新的营销页头/页脚：

1. 新建 `src/app/(marketing)/layout.tsx` 与 `page.tsx`。
2. 删除 `src/app/(public)/page.tsx`（或改成 `redirect("/")` 会自循环，必须删除）。
3. 确认 `/` 只匹配 `(marketing)/page.tsx`，`/apps` 等仍由 `(public)` 承接。
4. `(marketing)/layout.tsx` 引入 `marketing.css`，根节点 `theme-claude`，包含 `MarketingHeader`、`{children}`、`MarketingFooter`。

---

## 7. 分阶段实施步骤

> 每个 Step 完成后：运行验证命令 → 本地提交（中文 Conventional Commit）→ 继续下一步。不要跨阶段混合提交。

### 阶段 0 · 准备（0.5 天）

**Step 0.1 建立基线**

- 记录当前 `git rev-parse --short HEAD`。
- 运行 `npm run typecheck`、`npm run lint`、`npm run test`，保存结果，确认没有既有失败。
- 用浏览器截取 `/`、`/admin/apps`、`/developer/apps` 的 1440/390 基线图，存到本地临时目录（不要提交）。

**DoD**：基线命令全绿；截图可用于对比。

### 阶段 1 · 主题与首页（核心）

**Step 1.1 增加 Claude 令牌**

- 修改 `src/app/globals.css`：加入 3.1 的 `--claude-*` 与 `.theme-claude`。
- 不改动现有 `:root` 的 Apple/Liquid Glass 令牌（其他页面继续使用）。

**验证**：`npm run build` 通过；随便给一个元素加 `theme-claude` 目测颜色变化。

**Step 1.2 建立营销路由组**

- 新增 `(marketing)/layout.tsx`、`(marketing)/page.tsx`、`marketing.css`。
- 删除 `(public)/page.tsx`。
- 先渲染一个最小页面（导航 + 占位标题 + 页脚），确认 `/` 可访问，`/apps` 不受影响。

**验证**：`curl -I http://localhost:3000/` 200；`/apps` 200；无路由冲突报错。

**Step 1.3 实现首页静态区块**

- 按第 4 节实现导航、Hero（先静态舞台）、是什么、接入、能力、对比、问答、下载、页脚。
- 所有卡片网格落实等高规则；桌面 1440 与移动 390 截图检查。
- 文案使用附录 A 定稿，不改写。

**验证**：无横向溢出；H1 单行；舞台左右等高；代码页签可切换。

**Step 1.4 接入真实数据**

- 站点名：`getSiteSettings()`。
- 客户端下载：按 4.11 取单条客户端记录；首页不渲染应用列表/统计。
- 保留 `PageViewTracker`。
- 首页改为 server component + `Suspense` 骨架；交互组件（代码页签）保持 client。

**验证**：源码无 `AppCard` 列表；浏览器查看首页无应用卡片；下载按钮指向正确客户端。

**Step 1.5 首页收尾**

- 锚点 `scroll-margin-top: 80px`；焦点环；`prefers-reduced-motion`。
- 移动端：舞台只显示 4 张应用卡；代码块横向滚动不撑破页面。
- 删除旧首页遗留的常量、import、未使用组件引用。

**验证**：`npm run typecheck`、`npm run lint` 通过；1440/390 截图归档。

**提交**：`feat(web): 重做宣传首页并接入 Claude 设计语言`

### 阶段 2 · 后台信息架构与概览

**Step 2.1 菜单收敛**

- 修改 `admin/layout.tsx` 为 10 项，`developer/layout.tsx` 为 7 项（见 5.1）。
- 修改 `console-shell.tsx`：加 `theme-claude`、侧栏/顶栏样式、默认跳转。
- 修改 `site-header.tsx` 的 `consoleHref` 与登录后的重定向目标。
- 保留 `/admin/apps/new`、`/developer/apps/new` 路由，仅从菜单移除。

**验证**：菜单数量断言（可用简单脚本或人工数）；登录后落到 `/admin` 或 `/developer`（此时页面可能 404，下一步补）。

**Step 2.2 管理概览页**

- 新增 `admin/(dashboard)/page.tsx`。
- 按 5.3 实现指标行、待处理、最近活动、7 天图表。
- 所有指标接现有 service；拿不到的显示 `—`。
- 加 `Suspense` 骨架与空态。

**验证**：管理员登录 `/admin` 200；四指标有值或 `—`；待处理项可跳转；移动端无溢出。

**Step 2.3 开发者概览页**

- 新增 `developer/(dashboard)/page.tsx`。
- 按 5.8 实现，严格按开发者 ID 过滤。

**验证**：开发者 A 看不到开发者 B 的数据；管理员不能误入开发者概览（按现有 guard 行为）。

**提交**：`feat(console): 收敛后台菜单并新增概览页`

### 阶段 3 · 页签合并与旧链接兼容

**Step 3.1 账号管理**

- 新增 `admin/accounts/page.tsx`，双页签复用现有组件。
- 把 `developers/page.tsx`、`registration/page.tsx` 改为重定向薄页面。

**验证**：`/admin/developers`、`/admin/registration` 跳转后保留 `?q=` 等参数；页签切换正常。

**Step 3.2 数据中心**

- 新增 `admin/data/page.tsx`，三页签；把 stats/traffic 的内容拆成可复用区块（不要复制两份聚合逻辑）。
- 把 `stats/page.tsx`、`traffic/page.tsx` 改为重定向。
- 时间范围与应用筛选共用一套，切换页签不丢条件。

**验证**：三个页签数据与旧页面一致（抽查同一时间范围）；旧链接参数保留。

**Step 3.3 日志中心**

- 升级 `admin/logs/page.tsx` 为双页签；`changelog/page.tsx` 重定向。
- 开发者日志页加「操作 / 更新」页签；`developer/changelog` 重定向。

**验证**：旧链接全部可访问；更新日志只读；筛选可用。

**Step 3.4 开发者接入文档与设置**

- `/developer/docs` 顶部加 API Key 卡；`/developer/settings` 移除 API Key。
- 确认签发/复制/吊销仍走原接口与权限。

**验证**：开发者可在文档页完成签发并复制；设置页不再出现 Key。

**提交**：`feat(console): 合并账号/数据/日志入口并保留旧链接`

### 阶段 4 · 体验增强（可选，建议下一迭代）

按第 10 节优先级实施；每项独立提交，不阻塞前三阶段上线。

---

## 8. 测试与验收

### 8.1 命令

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

### 8.2 路由矩阵

| 路由 | 期望 |
| --- | --- |
| `/` | 200，无应用列表 |
| `/apps` | 200，旧样式不回归 |
| `/apps/[slug]` | 200 |
| `/docs` | 200 |
| `/admin` | 管理员 200；未登录跳登录 |
| `/admin/apps` | 200 |
| `/admin/accounts?tab=developers` | 200 |
| `/admin/data?tab=visits` | 200 |
| `/admin/logs?tab=audit` | 200 |
| `/admin/stats?days=7&app=xxx` | 307 → `/admin/data?tab=visits&days=7&app=xxx` |
| `/admin/traffic?days=7` | 307 → `/admin/data?tab=traffic&days=7` |
| `/admin/developers?q=lin` | 307 → `/admin/accounts?tab=developers&q=lin` |
| `/admin/registration` | 307 → `/admin/accounts?tab=registration` |
| `/admin/changelog` | 307 → `/admin/logs?tab=changelog` |
| `/developer` | 开发者 200 |
| `/developer/docs` | 200，含 API Key 卡 |
| `/developer/logs?tab=changelog` | 200 |
| `/developer/changelog` | 307 → `/developer/logs?tab=changelog` |

### 8.3 功能用例

1. 管理员登录 → 概览 → 点待处理「去发布」→ 进入对应应用/版本页。
2. 数据中心切换三个页签，时间范围与应用筛选保持不变。
3. 账号管理切换页签，创建/停用开发者、生成邀请码仍可用。
4. 日志中心切换页签，操作日志筛选与更新日志只读正常。
5. 开发者登录 → 概览只显示自己的数据 → 文档页签发 Key → 复制 → 吊销。
6. 旧链接带参数访问，跳转后参数不丢。
7. 权限：开发者访问 `/admin/**` 被拒/重定向；未登录访问控制台跳登录。

### 8.4 视觉验收

- 1440×900、1024×768、390×844 三档截图。
- 首页：H1 单行（桌面）；舞台左右等高；三卡/六卡/问答行高一致；无横向溢出。
- 后台：侧栏 248px；菜单文字对齐；指标行四列；面板等高；表格在 390 下可滚动且不撑破页面。
- 对比度决策已记录（见 3.6）。

### 8.5 性能与可访问性

- 首页除代码页签外不引入 client 组件；不加载外部字体；舞台为纯 CSS/文本。
- 后台移除首页级玻璃/极光依赖，减少 `backdrop-filter` 重绘。
- 键盘：Tab 可遍历导航、页签、按钮；焦点可见；`Esc` 关闭浮层（若有）。
- 屏幕阅读器：页签 `role/aria` 正确；装饰舞台 `aria-hidden`。

---

## 9. 风险与回滚

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 旧链接 404 | 书签/文档失效 | 保留薄重定向页，合并 query；上线后用 8.2 矩阵逐条验证 |
| 统计口径变化 | 历史数据对不上 | 数据中心只重排展示，不改编聚合函数与时间参数 |
| 权限回归 | 越权查看 | 所有新页面复用现有 guard；开发者概览按 developerId 过滤；增加人工越权用例 |
| 全局主题影响其他页 | `/apps` 等样式异常 | 主题只作用于 `.theme-claude`；其他页保持旧令牌；回归 `/apps`、详情、文档、登录 |
| `cacheComponents` 与动态数据 | 构建/首屏报错 | 读取 DB 的页面保留 `connection()` 与 `Suspense`；不要在构建期强行静态化 |
| CSP 限制字体 | 衬线字体缺失 | 只用系统字体回退；不要引入 Google Fonts |
| 设计稿演示脚本被误用 | 生产出现假数据/角色切换 | 明确禁止复制 `console.js` / `site.js`；所有数据走 service |
| 对比度不足 | 可访问性不达标 | 按钮使用 `--claude-coral-active` 或增大字号；记录决策 |

**回滚**：每个阶段一个提交；出问题按阶段 revert。旧页面保留重定向，可快速恢复原路由实现（从 git 历史取回）。

---

## 10. 后续优化 Backlog

按优先级排序；P0/P1 为下一迭代建议，P2 可排期。

| 优先级 | 事项 | 说明 | 是否改数据模型 |
| --- | --- | --- | --- |
| P0 | 命令面板 ⌘K | 页面跳转 + 应用/开发者搜索；移动端抽屉菜单 | 否 |
| P0 | 应用列表/卡片切换与批量操作 | 批量归档、改分区、设推荐位 | 否 |
| P1 | 数据中心 CSV 导出 | 按当前筛选导出应用、日期、下载、安装、流量 | 否 |
| P1 | 版本淘汰一键处理 | 展示仍在该版本的设备数，再归档 | 否 |
| P1 | 发布检查清单 | 图标尺寸、截图数量、简介长度、包名冲突 | 否 |
| P1 | 审计检索增强 | 按对象（应用/开发者）筛选，而非仅关键词 | 否 |
| P2 | 公告增强 | 定时发布、模板复用、按应用归属定向 | 可能 |
| P2 | 存储维护聚合 | 草稿回收、旧版本清理、孤儿文件扫描 | 否 |
| P2 | 移动端后台适配 | 概览、应用列表、发布向导优先 | 否 |
| P2 | 全站主题统一 | 将 `.theme-claude` 扩展到 `/apps`、详情、文档、登录 | 否 |

---

## 11. 交付与提交规范

- 每个 Step 一个提交，信息格式：
  - `feat(web): ...`
  - `feat(console): ...`
  - `refactor(console): ...`
  - `fix(web): ...`
- 提交正文写：改了什么、为什么、验证命令与结果。
- 不 push，不建远端分支，不改 `.env`。
- 完成后输出一份简短报告：阶段、文件清单、验证结果、遗留项、截图路径。
- 若发现设计与现状冲突，停止该分支，记录在报告里，按本文档目标 IA 决策，不要自行扩大范围。

---

## 附录 A · 首页文案定稿

### 导航

应用仓库 · 是什么 / 能力 / 接入 / 对比 / 问答 · 浏览应用 · 登录控制台

### Hero

- eyebrow：自托管应用分发
- H1：一个仓库，装下所有应用版本。
- 副标题：安装包、历史版本与更新通道都留在自己的服务器，客户端一次请求完成更新检查。
- 按钮：下载 Android 客户端 / 阅读接入文档
- meta：无需 SDK · 签名下载 · 支持增量更新

### 01 是什么

- 标题：不是应用市场，是一条完整的分发链路。
- 引导：从安装包上传、版本发布，到客户端的更新检查与签名下载，全部由自己掌握。
- 卡片：
  1. 自托管仓库——应用信息、安装包、图标与截图存放在自己的磁盘。版本独立推进，历史版本随时回滚。
  2. 更新通道——客户端启动时请求一次，拿到新版本、更新日志与带签名的下载地址，按 SHA-256 校验。
  3. 分权控制台——管理员与开发者共用登录入口，按角色进入各自控制台；私有应用不进公开列表。

### 02 接入

- 标题：控制台完成发布，客户端只加一个请求。
- 引导：不引入 SDK，也不改动构建流程。更新检查是标准 HTTP 接口，任何能发请求的客户端都能接入。
- 步骤：
  1. 上传安装包——选择 APK，自动解析包名、版本、图标与截图，暂存为待发布版本。
  2. 确认并发布——补充文案与可见性，保存后立即成为当前版本，可随时回滚。
  3. 客户端请求——调用更新检查或一站式同步接口，按返回的签名地址下载并校验。
- 代码脚注：下载地址默认 30 分钟有效 / 完整字段说明 →

### 03 能力

- 标题：每一项都能单独使用。
- 引导：覆盖从上传解析到客户端更新的完整链路，按需要取用。
- 卡片：上传即解析 / 版本与回滚 / 更新检查接口 / 一站式同步 / 私有分发 / 数据与洞察（说明见设计稿）。

### 04 对比

- 标题：什么时候适合自建。
- 引导：应用只发给固定用户、内部团队或自己的多台设备时，自建仓库通常比第三方市场更省事。不需要上架审核，也不需要把设备数据交给平台。
- 表：维度 / 第三方应用市场 / 应用仓库；上架流程、数据归属、更新通道、私有分发、安装包托管。

### 05 问答

1. 接入需要引入 SDK 吗？——不需要。更新检查是标准 HTTP 接口，任何能发请求的客户端都能接入；文档里提供 Kotlin、Flutter、React Native、Node.js 示例。
2. 下载链接会过期吗？——默认 30 分钟有效，避免安装包被长期外链。客户端续传失败时会重新换取地址再继续下载。
3. 安装包存放在哪里？——存放在服务器本地磁盘的存储目录，数据库只保存元信息；迁移时打包存储目录即可。
4. 私有应用怎么分发？——把可见性设为私有即可。私有应用不会出现在公开列表与公开接口，只有归属开发者和管理员能访问。
5. 能统计安装与设备吗？——可以。客户端按设备标识上报安装与版本快照，后台按设备去重，并提供访问、下载、安装与版本分布统计。
6. 支持脚本或流水线发布吗？——支持。开发者可以自助签发 API Key，通过 Bearer 鉴权调用上传与版本接口，把发布接进 CI。

### 下载区

- 标题：下载 Android 客户端
- 说明：在手机上浏览、安装与更新；已安装的应用直接显示「打开」。客户端自身也通过同一套通道升级。
- meta：Android 8.0 及以上 / 增量更新与断点续传 / 安装包由应用仓库统一分发
- 按钮：获取最新版本 / 安装说明

### 页脚

- 应用仓库：自托管应用分发与更新通道。安装包、版本与数据都留在自己的服务器。
- 产品：是什么 / 能力 / 接入
- 资源：接入文档 / 浏览应用 / 登录控制台
- 联系：service@01iot.top / 常见问题
- 版权：© 2026 应用仓库 · 自托管 · 应用分发与更新通道

---

## 附录 B · 菜单映射速查

### 管理后台

| 现状 | 目标 | 处理 |
| --- | --- | --- |
| 应用管理 | 应用管理 | 保留 |
| 新建应用 | — | 从菜单移除，保留路由 |
| 分区管理 | 分区管理 | 保留 |
| 开发账号 | 账号管理（开发者页签） | 合并 |
| 注册管理 | 账号管理（注册页签） | 合并 |
| 数据统计 | 数据中心（访问 / 下载与安装页签） | 合并 |
| 流量统计 | 数据中心（流量页签） | 合并 |
| 推荐位管理 | 推荐位 | 改名 |
| 公告管理 | 公告 | 改名 |
| 成就管理 | 成就 | 改名 |
| 操作日志 | 日志中心（操作页签） | 合并 |
| 更新日志 | 日志中心（更新页签） | 合并 |
| 系统设置 | 系统设置 | 保留 |
| — | 概览 | 新增 |

### 开发者门户

| 现状 | 目标 | 处理 |
| --- | --- | --- |
| 我的应用 | 我的应用 | 保留 |
| 新建应用 | — | 从菜单移除，保留路由 |
| 数据统计 | 数据统计 | 保留 |
| 我的成就 | 我的成就 | 保留 |
| 操作日志 | 操作日志（操作页签） | 保留 |
| 更新日志 | 操作日志（更新页签） | 合并 |
| 接入文档 | 接入文档（含 API Key） | 保留并增强 |
| 账号设置 | 账号设置（移除 API Key） | 保留并精简 |
| — | 概览 | 新增 |

---

## 附录 C · 设计稿与生产实现的对应关系

| 设计稿 | 生产实现 |
| --- | --- |
| `design/revamp-v8/index.html` | `src/app/(marketing)/page.tsx` + `src/components/marketing/**` |
| `design/revamp-v8/site.css` | `marketing.css` + Tailwind 工具类 + `.theme-claude` |
| `design/revamp-v8/console.html` | `admin/(dashboard)/**` 与 `developer/(dashboard)/**` |
| `design/revamp-v8/console.css` | `globals.css` 的 `.theme-claude` + 现有 Tailwind 组件类 |
| `design/revamp-v8/review-report.html` | 本文档第 2、5、10 节的事实来源 |
| `DESIGN.md` | 令牌与字体、圆角、动效的唯一依据 |

> 设计稿中的 `site.js`（代码页签/复制）与 `console.js`（角色切换/页面切换/命令面板）只是原型交互，不要直接拷贝；生产实现用 React 状态、URL 参数与真实路由。

---

## 附录 D · 控制台布局 v9 落地记录（2026-12-04）

在 v8 外壳基础上完成登录后全量界面改造，范围限定 `.console-shell`，不触碰营销首页与 `/apps` 前台。

| 模块 | 落地内容 |
| --- | --- |
| 设计原语 | `globals.css` 新增 `.console-head` / `.console-title` / `.console-metrics` / `.console-panel` / `.console-tabs` / `.console-table` / `.status-pill` / `.console-dark` 等，统一 12px 面板、8px 控件、1px 发丝线；移除控制台强制 16px 小字的旧规则 |
| 外壳 | 248px 软色侧栏（品牌 → 分组菜单 → 底部用户卡）、56px 顶栏（动态面包屑 + 浏览应用）、移动端横向菜单；内容最大宽 1240 |
| 共享组件 | `PageHeader` 改为 eyebrow + 衬线标题 + 说明；`StatCard` 改为指标带单元；`ConsoleTabs` 改为下划线页签；`AuditLogList` 与 `LogFilterBar` 改为控制台表格与工具栏 |
| 管理后台 | 概览改为指标带 + 双栏待办/活动 + 深色下载卡；应用管理由卡片网格改为指标带 + 工具栏 + 表格；应用详情统一页头与页签；账号管理开发者列表改为表格 |
| 开发者门户 | 概览与我的应用改为指标带 + 面板/表格；数据统计指标带同步 |
| 登录页 | 奶油画布 + 衬线标题 + 控制台面板，统一入口保留原登录逻辑 |

验证：`npm run typecheck`、`npm run lint`、`npm run test`（136 通过）、`npm run build` 全部通过；浏览器实测概览、应用管理、账号管理、数据中心、日志中心、分区管理、系统设置，390px 无整页横向溢出。

### 附录 D · 第二批反馈修订（2026-12-04）

| 问题 | 处理 |
| --- | --- |
| 侧栏菜单标题不统一、文字可能被遮挡 | 管理端与开发者端菜单全部改为四字标题；侧栏增至 256px，导航区预留滚动条槽位，标签改为不换行；新增「接入文档」菜单项 |
| 日期选择器出现内部滚动条 | 日历改用独立 `.date-panel`，取消 `max-height` 与 `overflow`，完整展开；压缩行高保证 768px 视口内可见 |
| 日期/范围切换丢失页签 | 新增 `AnalyticsFilters` 客户端筛选条；范围、应用、自定义日期跳转统一保留当前查询参数 |
| 数据统计页排版混乱 | 统一为「筛选条 → 指标带 → 面板」；流量页改为图表 + 区间摘要双栏；概览的规模数据独立成面板 |
| 无效占位操作 | 移除概览的禁用「导出周报」按钮；应用列表仅多页时显示分页 |
| 新建应用流程不顺手 | 长表单底部改为常驻操作条；「上一步 / 下一步」顺序调整为左返回、右继续 |

验证：`npm run typecheck`、`npm run lint`、`npm run test`（136 通过）、`npm run build` 全部通过；浏览器实测菜单无截断、日期面板无内部滚动、四页签筛选保持当前页签、`/admin/docs` 正常展示。

### 附录 D · 第三批反馈修订（2026-12-04）

| 问题 | 处理 |
| --- | --- |
| 注册设置页过于纵向 | 改为 `lg` 起双列：左侧注册模式，右侧邀请码管理；移动端保持单列 |
| 数据中心日期组件被遮挡 | 日期面板父级增加 `.console-panel--flow { overflow: visible }`，浮层不再被面板裁剪；日历高度压缩后可在 768px 视口内完整展开 |
| 分布卡片会随数据增长 | 概览卡片默认展示前 6 条，渠道/IP/设备/系统、最近活跃设备、版本分布与应用排行均可在原位「展开全部」，各取最多 100 行，不因数据增长把首页撑长 |
| 概览与明细内容重叠 | 取消为拆分而拆分的页签：管理端数据中心只保留「数据概览 / 流量分析」，概览按「指标 → 趋势 → 受众来源 → 设备与版本 → 应用排行」纵向阅读；开发者端移除「统计概览 / 访问明细」切换，明细统一在卡片内展开 |
| 统计页缺少结果解读 | 下载次数补充「下载 / 浏览」转化率，安装上报补充「安装 / 下载」转化率 |
| 草稿待办无法直达 | 应用列表新增发布状态筛选；概览「去发布」直达 `?status=draft` |

验证：`npm run typecheck`、`npm run lint`、`npm run test`（136 通过）、`npm run build` 全部通过；浏览器使用 `devtest / 12345678` 实测管理端仅剩两个数据页签、IP 卡片「展开全部 8 条」原位展开、开发者统计页无视图切换且为单页纵向结构、注册设置双列与日期浮层完整展示。
