# 设计令牌（Design Tokens）

单一来源：`src/app/globals.css`。所有颜色、圆角、字号都先在这里定义，组件只引用变量或由变量生成的工具类，禁止在组件里写死色值与圆角。

## 1. 作用域（Scope）

| 作用域 | 选择器 | 覆盖范围 | 视觉语言 |
| --- | --- | --- | --- |
| 默认 | `:root` / `@theme` | 前台公开页、应用详情、文档、登录/注册 | Apple：Action Blue + Liquid Glass |
| 奶油主题 | `.theme-claude` | 控制台根容器、营销首页 | Claude：奶油底 + coral 强调 |
| 控制台布局 | `.console-shell` | 控制台内页 | v9：实心奶油面、1px 发丝线、12px 面板、8px 控件 |

`.theme-claude` 会重写 `--color-brand` 等语义变量；`.console-shell` 只收紧密度与圆角，不再另起色板。全局 Toast / 确认弹窗渲染在 `body` 顶层，不在上述作用域内，因此单独用 `--claude-*` 变量补齐样式（`.app-toast`、`.app-confirm-panel`、`.feedback-btn`）。

## 2. 颜色

### 2.1 语义令牌（两种主题共用）

| 令牌 | 亮色取值 | Tailwind 工具类 | 用途 |
| --- | --- | --- | --- |
| `--color-brand` | `#0066cc` / coral `#cc785c` | `text-brand` `bg-brand` | 交互强调、链接、图标 |
| `--color-brand-deep` | `#0071e3` / `#a9583e` | `text-brand-deep` | hover 态 |
| `--color-brand-soft` | `#eaf3fb` / `#f4e6df` | `bg-brand-soft` | 品牌色浅底 |
| `--color-danger` | `#c0392b` | `text-danger` `bg-danger` | 错误文字、危险操作主色 |
| `--color-danger-strong` | `#a93226` | `hover:bg-danger-strong` | 危险按钮 hover |
| `--color-danger-soft` | `#fdf2f1` | `bg-danger-soft` | 错误提示底色 |
| `--color-danger-soft-strong` | `#fbe6e4` | `hover:bg-danger-soft-strong` | 危险胶囊 hover |
| `--color-danger-line` | `#e7bcbc` | `border-danger-line` | 危险按钮描边 |
| `--color-ink` / `--color-ink-muted` | `#1d1d1f` / `#67676f` | `text-ink` `text-ink-muted` | 正文 / 次要文字 |
| `--color-canvas` / `--color-parchment` | `#ffffff` / `#f5f5f7` | `bg-canvas` `bg-parchment` | 画布 / 米白面 |
| `--color-hairline` | `#e0e0e0` | `border-hairline` | 1px 分隔线 |

原始值定义：`--danger-fg`、`--danger-fg-strong`、`--danger-bg`、`--danger-bg-strong`、`--danger-line`；`@theme` 中的 `--color-danger*` 引用它们，保证「改一处、全站生效」。

### 2.2 奶油主题专用

| 令牌 | 取值 | 用途 |
| --- | --- | --- |
| `--claude-canvas` | `#faf9f5` | 页面底色、面板底色 |
| `--claude-soft` | `#f5f0e8` | 次级面、hover 底色 |
| `--claude-card` | `#efe9de` | 卡片面 |
| `--claude-strong` | `#e8e0d2` | 进度条轨道 |
| `--claude-ink` | `#141413` | 主文字 |
| `--claude-body` | `#3d3d3a` | 正文 |
| `--claude-muted` | `#6c6a64` | 次要文字（13.5px 及以下说明文字） |
| `--claude-muted-soft` | `#8e8b82` | 仅限 11px 辅助标签 |
| `--claude-hair` | `#e6dfd8` | 发丝线 |
| `--claude-coral` | `#cc785c` | 强调色、图标、描边、装饰条 |
| `--claude-coral-active` | `#a9583e` | 强调文字、图标前景、hover |
| `--claude-coral-soft` | `#f4e6df` | coral 浅底 |
| `--claude-coral-btn` | `#a9583e` | **主按钮默认底色**（白字 4.8:1） |
| `--claude-coral-btn-hover` | `#8f4732` | 主按钮 hover |
| `--claude-red` | `#c64545` | 错误图标 / 错误进度条 |

## 3. 对比度规则

- `#cc785c` 上的白字仅约 **3.3:1**，不满足 WCAG AA 4.5:1。因此：
  - 主按钮（`.theme-claude .btn-primary`、`.feedback-btn--primary`、营销 `.mk-btn--primary`）统一用 `--claude-coral-btn`（`#a9583e`，约 4.8:1）。
  - 13.5px 及以下的 coral 文字（eyebrow、徽标、统计值）改用 `--claude-coral-active`。
  - coral 只保留给图标、描边、装饰条、进度条等非文字元素（图形对比度要求 3:1）。
- 危险色一律走 `--color-danger*` 令牌，不再出现 `#c0392b` / `#fdf2f1` / `rose-*` 硬编码。

## 4. 圆角阶梯

| 令牌 / 值 | 用途 |
| --- | --- |
| `--radius-utility` `8px` | 按钮、输入框、菜单项、控制台控件 |
| `--radius-pearl` `11px` | 通用输入框与珍珠面 |
| `--radius-card` `18px`（控制台内收敛为 `12px`） | 卡片、面板、表格容器 |
| `10px` / `12px` / `14px` | 控制台次级面板 / 面板 / 下拉面板与确认弹窗 |
| `999px` | 胶囊：状态标签、分段控件、开关 |

控制台内 `rounded-[18px] → 12px`、`rounded-[14px] → 10px`、`rounded-[11px] → 8px` 由 `.console-shell` 统一覆写，组件不需要分别适配。

## 5. 字体阶梯

| 层级 | 默认作用域 | 控制台 | 字体 |
| --- | --- | --- | --- |
| 页面标题 | 30px / 40px（≥640px） | 36px（移动 28px） | Apple：系统无衬线；奶油：`--claude-serif` |
| 小节标题 | 24px / 34px | 14px 面板头 | 同上 |
| 正文 | 17px / 1.47 | 13.5px / 1.65 | `--font-sans` |
| 次要说明 | 15px | 12px | `--claude-muted` |
| 辅助标签 | 11px | 11px（大写 0.1em 字距） | `--claude-muted-soft` |
| 代码 | 12.5px | 12px | `--font-mono` |

品牌衬线栈：`--claude-serif`（Cormorant Garamond → Tiempos Headline → Songti SC → 思源宋体 → SimSun）。不加载外部字体。

## 6. 使用约定

1. 新增组件先选语义令牌，找不到再补令牌，不允许直接写十六进制色值或 `rose-*`。
2. 危险语义用 `danger`，营销/发布成功的红色不属于危险语义，使用 `--claude-red` 或状态胶囊色。
3. 圆角一律用令牌或控制台覆写后的档位，不再出现新的任意值。
4. 修改令牌后跑 `npm run typecheck && npm run build`，并在浏览器确认控制台、前台、全局弹窗三处同时生效。
