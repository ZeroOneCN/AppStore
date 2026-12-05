# AppStore 接口说明

公开浏览与更新检查无需登录；后台接口使用登录后下发的会话 Cookie（`appstore_session`）。
完整机器可读描述见 `GET /api/openapi`（OpenAPI 3.1；匿名仅公开接口，开发者额外包含 `/api/dev/*`，管理员包含全部），本文补充调用示例与常见场景。

- 基地址：`BASE_URL`（开发默认 `http://localhost:3000`）
- 返回格式：除下载接口外均为 JSON，错误结构为 `{ "error": { "code": "...", "message": "..." } }`
- 缓存：公开列表与详情遵循页面缓存策略；更新检查、下载短链与后台接口均为 `no-store`
- 浏览调试：浏览器直接打开 JSON 接口会自动渲染带语法高亮的美化视图；程序调用仍返回原始 JSON，追加 `?format=json` 可强制原始内容
- 频率限制：按 IP 计数，超出统一返回 429；安装上报带 `Retry-After` 响应头

| 接口 | 限制 | 说明 |
|---|---|---|
| `GET /api/update/check` | 120 次 / 分钟 / IP | 客户端启动时检查一次即可 |
| `POST /api/analytics/install` | 120 次 / 分钟 / IP | 超出返回 429 与 `Retry-After` |
| `POST /api/analytics/pageview` | 60 次 / 分钟 / IP | 前台信标自动调用，超限静默丢弃 |
| `POST /api/auth/login` | 连续失败 5 次 | 锁定 5 分钟 |

## 一、公开接口

### 1. 应用列表

`GET /api/public/apps`

| 参数 | 说明 |
|---|---|
| `q` | 关键词，匹配名称与简介 |
| `category` | 分类精确匹配 |
| `tag` | 标签精确匹配 |
| `developer` | 开发者 ID 或开发者用户名，用于开发者主页筛选其名下作品 |
| `type` | 分区标识，默认 `ANDROID` / `WEB`，由后台「分区管理」维护 |
| `sort` | `recent`（默认，按新版本发布时间倒序，编辑资料不影响）/ `name` / `downloads`；置顶应用始终优先 |

```bash
curl "$BASE_URL/api/public/apps?type=ANDROID&sort=downloads"
```

响应：

```json
{
  "total": 4,
  "items": [
    {
      "id": "cmww2f1mh00038fbgtgiytzcm",
      "slug": "ai-jian-shen",
      "name": "爱健身",
      "summary": "1324 个动作、离线可用、无需注册的徒手健身 App",
      "type": "ANDROID",
      "section": { "key": "ANDROID", "name": "Android", "mode": "RELEASE" },
      "category": "健康",
      "tags": ["健身", "离线", "无需注册"],
      "iconUrl": "/api/assets/icons/xxx.png",
      "packageName": "com.aijianshen.app",
      "visibility": "PUBLIC",
      "pinned": false,
      "downloadCount": 0,
      "updatedAt": "2026-11-25T09:00:00.000Z",
      "currentVersion": { "versionName": "1.9.5", "versionCode": 16, "publishedAt": "..." }
    }
  ]
}
```

### 2. 应用详情

`GET /api/public/apps/{slug}`

在列表字段基础上增加 `description`、`screenshots`（可直接访问的站内地址）、`webUrl`、`currentRelease`（含 `downloadUrl`、`sha256`、`minSdk`）与 `releases`（已发布版本列表）。`description` 支持 Markdown（标题、列表、代码块、引用、表格、链接），Web 详情页与 Android 客户端均按 Markdown 渲染。私有或不存在返回 404。

### 3. 版本列表

`GET /api/public/apps/{slug}/releases` —— 返回该应用所有已发布版本（版本号倒序）。

### 4. 下载短链

`GET /api/public/releases/{id}/download-ticket` —— 返回签名后的 `downloadUrl` 与过期时间，避免直接暴露存储路径。

### 5. 下载 APK

`GET /api/download/{id}?expires=...&signature=...` —— 返回 APK 流，支持 `Range` 断点续传（206）。签名过期返回 410。

### 6. 分区列表

`GET /api/public/sections` —— 返回已启用分区，供前端筛选与表单使用。`mode` 为 `RELEASE`（安装包应用）或 `WEB`（网页作品）。

```json
{
  "total": 2,
  "items": [
    { "key": "ANDROID", "name": "Android", "mode": "RELEASE" },
    { "key": "WEB", "name": "网页作品", "mode": "WEB" }
  ]
}
```

## 二、应用内更新检查

`GET /api/update/check?packageName={包名}&versionCode={当前版本号}`

```json
{
  "hasUpdate": true,
  "forceUpdate": false,
  "reason": null,
  "latest": {
    "versionName": "1.9.5",
    "versionCode": 16,
    "changelog": "1.9.5：动作库与训练计划优化",
    "fileSize": 99733590,
    "sha256": "…",
    "minSdk": 24,
    "minSupportedVersionCode": 8,
    "downloadUrl": "/api/download/…?expires=…&signature=…",
    "publishedAt": "2026-11-25T09:00:00.000Z"
  }
}
```

约定：
- 应用不存在或没有正式版本时仍返回 200，`hasUpdate=false`、`reason="NOT_FOUND"`
- `forceUpdate` 由版本的强制更新标记或 `minSupportedVersionCode` 判定
- `downloadUrl` 已带签名，可直接下载；有效期 10 分钟，请使用 HTTPS 并校验 `sha256`
- 只返回「公开 + 已发布」的版本；单 IP 每分钟最多 120 次，超出返回 429
- 开发者可在门户「接入文档」页查看 Kotlin / Flutter 示例（`/developer/docs`）

## 三、客户端上报（可选）

### 1. 安装 / 更新上报

`POST /api/analytics/install`，`Content-Type: application/json`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `packageName` | string | 是 | 应用包名，必须与后台记录一致 |
| `versionCode` | integer | 是 | 安装或更新后的版本号 |
| `installType` | string | 是 | `install` 首次安装，`update` 覆盖更新 |
| `deviceId` | string | 否 | 设备持久标识，推荐 `aid:<ANDROID_ID>`；服务端优先级 `aid:` > 可用 MAC > 其他 ID |
| `deviceMac` | string | 否 | 设备硬件 MAC，仅作附加属性与兜底；随机或占位地址会被忽略 |
| `deviceModel` | string | 否 | 设备型号，如 `Pixel 8` |
| `osVersion` | string | 否 | 系统版本，如 `Android 15` |
| `channel` | string | 否 | 分发渠道，与页面 `?from=` 对应 |

```bash
curl -X POST "$BASE_URL/api/analytics/install" \
  -H "Content-Type: application/json" \
  -d '{"packageName":"com.example.app","versionCode":12,"installType":"install","deviceId":"aid:9774d56d682e549c","deviceModel":"Pixel 8","osVersion":"Android 15"}'
```

成功返回 `{"ok":true}`；参数缺失或非法返回 400；包名未匹配到应用返回 404。带设备标识时同一设备同一版本 24 小时内重复上报自动去重，无标识时按 IP + 型号在 5 分钟内去重。安装或更新完成后的首次启动调用一次即可。

> 设备唯一性：Android 端读取 `Settings.Secure.ANDROID_ID` 生成 `aid:<ANDROID_ID>` 并在本地持久化，卸载重装不变；Android 10+ 的 Wi-Fi MAC 会按 SSID 随机化，不能作为主键。同步、安装上报与版本快照三个接口共用同一套设备键规则，接入方按此约定上报即可获得同样的设备去重与归并。

### 2. 页面浏览上报

`POST /api/analytics/pageview`，由前台页面信标自动调用，接入方通常无需关心。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 是 | 页面路径，如 `/apps` |
| `appId` | string | 否 | 应用详情页对应的应用 ID |
| `channel` | string | 否 | 来源渠道 |
| `referrer` | string | 否 | 来源地址，缺省时读取 Referer 请求头 |

成功返回 204 空响应；爬虫 UA 会被忽略，不产生统计记录。

## 四、后台接口

登录后浏览器自动携带 Cookie；脚本可用 `curl -c cookies.txt` 保存会话。

| 方法与路径 | 说明 |
|---|---|
| `POST /api/auth/login` | 管理员与开发者统一登录：`{ "username", "password" }`，返回 `role` 与 `redirectTo`，连续失败会触发限流（429） |
| `POST /api/auth/logout` | 撤销服务端会话（旧令牌立即失效）并清除统一会话 Cookie |
| `POST /api/auth/password` | `{ "currentPassword", "newPassword" }`，按会话角色修改管理员或开发者密码，新密码至少 8 位；改密后所有旧会话立即失效 |
| `GET /api/admin/apps` | 全部应用（含私有与草稿） |
| `POST /api/admin/apps` | 创建应用；`slug` 重复时自动追加序号，包名重复报 400 |
| `PUT /api/admin/apps/{id}` | 更新应用，仅传需要修改的字段 |
| `DELETE /api/admin/apps/{id}` | 删除应用、版本记录与磁盘文件 |
| `POST /api/admin/apps/{id}/releases` | 请求体为 APK 二进制流；`X-Version-Changelog` 头传 URL 编码的更新日志 |
| `POST /api/admin/releases/{id}/publish` | 发布并设为当前版本 |
| `POST /api/admin/releases/{id}/archive` | 归档版本 |
| `POST /api/admin/releases/{id}/set-current` | 切换到该版本（回滚） |
| `DELETE /api/admin/releases/{id}` | 删除历史版本，当前版本返回 400 |
| `GET/POST /api/admin/developers` | 开发者列表（含应用数）/ 创建开发者 |
| `PATCH /api/admin/developers/{id}` | `{ "status": "ACTIVE" \\| "DISABLED" }` 启停 |
| `POST /api/admin/developers/{id}/reset-password` | 重置密码，明文仅在本次响应返回一次 |
| `GET/PUT /api/admin/recommendations` | APP 首页推荐位：读取推荐位与公开应用选项 / 提交长度 4 的 `appIds` 数组（`null` 表示留空），仅管理员 |
| `GET/POST /api/admin/achievements` | 成就列表（含解锁人数）/ 新建成就：名称、说明、图标、指标、阈值 |
| `PATCH/DELETE /api/admin/achievements/{id}` | 更新成就配置 / 删除成就及解锁记录 |
| `PATCH /api/admin/achievements/settings` | `{ "enabled": true }` 切换成就系统总开关 |
| `GET /api/admin/achievements/{id}/unlocks` | 查看成就解锁人数与开发者名单 |
| `POST/DELETE /api/admin/achievements/{id}/grant` | `{ "developerId" }` 手动发放 / 收回成就 |

## 五、开发者接口

管理员与开发者共用统一会话 Cookie（`appstore_session`），角色由令牌载荷区分；开发者接口只能操作归属自己的应用。

| 方法与路径 | 说明 |
|---|---|
| `POST /api/auth/login` | 统一登录；使用开发者账号登录时返回 `role=developer` |
| `POST /api/auth/logout` / `POST /api/auth/password` | 统一登出 / 修改自己的密码 |
| `GET/POST /api/dev/apps` | 我的应用列表 / 创建应用（归属自动写入） |
| `GET/PUT /api/dev/apps/{id}` | 应用详情与版本记录 / 更新基础资料 |
| `POST /api/dev/apps/{id}/releases` | 二进制流上传 APK，解析成功后自动发布为当前版本 |
| `POST /api/dev/apps/{id}/icon`、`POST/DELETE .../screenshots` | 图标与截图管理 |
| `POST /api/dev/releases/{id}/set-current` / `archive` | 切换当前版本 / 归档 |
| `DELETE /api/dev/releases/{id}` | 删除历史版本（当前版本禁止） |
| `POST /api/dev/achievements/seen` | `{ "ids": ["成就 ID"] }` 标记成就弹窗已展示，避免重复弹出 |

上传示例：

```bash
curl -c cookies.txt -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"…"}'

curl -b cookies.txt -X POST "$BASE_URL/api/admin/apps/{id}/releases" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Version-Changelog: 1.9.5%EF%BC%9A%E4%BC%98%E5%8C%96" \
  --data-binary @app-release.apk
```

版本号、包名、签名指纹与图标全部从 APK 自动解析；版本号重复会在落盘前被拒绝（409）。

## 六、健康检查与运维

`GET /api/health` —— 检查数据库连通性与存储目录可写权限，正常返回 200，异常返回 503，响应禁用缓存，适合监控与部署探活：

```json
{
  "status": "ok",
  "checks": { "database": true, "storage": true },
  "uptime": 128,
  "timestamp": "2026-11-27T14:10:09.000Z"
}
```

`npm run analytics:prune` —— 清理过期统计事件，默认保留 180 天，可用 `ANALYTICS_RETENTION_DAYS` 调整，建议配合 cron 每天执行。

## 七、页面与元数据

| 路径 | 说明 |
|---|---|
| `/api/openapi` | OpenAPI 3.1 描述，浏览器访问为可视化文档；匿名仅公开接口，开发者额外可见 `/api/dev/*`，管理员可查看全部 |
| `/manifest.webmanifest` | PWA 清单（可添加到主屏） |
| `/robots.txt` | 抓取规则，屏蔽 `/admin` 与 `/api` |
| `/sitemap.xml` | 首页与公开应用详情 |
| `/opengraph-image` | 1200×630 分享卡片图 |
