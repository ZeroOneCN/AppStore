import { originFromRequest } from "@/server/http/base-url";
import { getSession } from "@/server/http/session";
import { renderOpenApiHtml } from "./openapi-html";

/**
 * 按访问者角色裁剪接口清单：
 * 匿名仅公开接口，开发者额外可见 /api/dev，管理员可见全部。
 * @param paths 完整接口清单
 * @param role 当前会话角色
 * @returns 裁剪后的接口清单
 */
function filterPaths(
  paths: Record<string, unknown>,
  role: "admin" | "developer" | null,
): Record<string, unknown> {
  if (role === "admin") return paths;
  return Object.fromEntries(
    Object.entries(paths).filter(([key]) => {
      if (key.startsWith("/api/admin")) return false;
      if (key.startsWith("/api/dev")) return role === "developer";
      if (key.startsWith("/api/apk-upload")) return role !== null;
      return true;
    }),
  );
}

/**
 * 输出 OpenAPI 3.1 描述：浏览器访问时渲染可视化文档，工具请求返回 JSON。
 * 匿名仅暴露公开接口，开发者额外可见开发端接口，管理员可查看全部。
 * @param request HTTP 请求，用于推导当前部署地址
 * @returns HTML 文档或 OpenAPI JSON
 */
export async function GET(request: Request): Promise<Response> {
  const base = originFromRequest(request);
  const session = await getSession();
  const role = session?.role ?? null;
  const description =
    role === "admin"
      ? "应用仓库的公开浏览、下载与更新检查接口，以及管理与开发者接口。"
      : role === "developer"
        ? "应用仓库的公开浏览、下载与更新检查接口，以及开发者接口。"
        : "应用仓库的公开浏览、下载与更新检查接口。";

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "应用仓库 API",
      version: "1.0.0",
      description,
    },
    servers: [{ url: base, description: "当前部署" }],
    tags: (
      [
        { name: "public", description: "公开接口，无需登录" },
        { name: "update", description: "应用内更新检查" },
        { name: "client", description: "客户端一站式同步（推荐）：检查更新 + 版本快照 + 安装事件" },
        { name: "analytics", description: "客户端可选上报（页面浏览、安装与更新）" },
        { name: "upload", description: "APK 分片上传：5 MB 分片、断点续传、按分片哈希落盘" },
        { name: "ops", description: "运维与健康检查" },
        { name: "admin", description: "管理后台接口，需管理员会话 Cookie" },
        { name: "dev", description: "开发者接口，仅能访问本人数据" },
      ] as Array<{ name: string; description: string }>
    ).filter((tag) => {
      if (tag.name === "admin") return role === "admin";
      if (tag.name === "dev") return role === "admin" || role === "developer";
      if (tag.name === "upload") return role !== null;
      return true;
    }),
    components: {
      securitySchemes: {
        sessionCookie: { type: "apiKey", in: "cookie", name: "appstore_session" },
        bearerApiKey: {
          type: "http",
          scheme: "bearer",
          description:
            "开发者 API Key，形如 ak_xxx。仅对 /api/dev 接口生效；scope=READ 的只读 Key 无法发布、修改或删除，写接口会返回 403；签发与吊销必须使用登录会话（Cookie），不能用 Key 自我复制。",
        },
      },
      headers: {
        RetryAfter: {
          description: "建议等待的秒数，客户端应在该时间后重试",
          schema: { type: "integer" },
        },
      },
      schemas: {
        AppCard: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            name: { type: "string" },
            summary: { type: "string" },
            type: { type: "string", description: "分区标识，取值由后台分区管理维护" },
            section: {
              type: "object",
              description: "所属分区",
              properties: {
                key: { type: "string" },
                name: { type: "string" },
                mode: { type: "string", enum: ["RELEASE", "WEB"] },
              },
            },
            category: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            iconUrl: { type: ["string", "null"] },
            packageName: { type: ["string", "null"] },
            visibility: { type: "string", enum: ["PUBLIC", "PRIVATE"] },
            pinned: { type: "boolean" },
            recommendPosition: { type: ["integer", "null"], description: "APP 首页推荐位序号（1-4）" },
            downloadCount: { type: "integer" },
            updatedAt: { type: "string", format: "date-time" },
            currentVersion: {
              type: ["object", "null"],
              properties: {
                versionName: { type: "string" },
                versionCode: { type: "integer" },
                publishedAt: { type: "string", format: "date-time" },
              },
            },
          },
        },
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
        Release: {
          type: "object",
          description: "版本记录，后台与开发者接口共用",
          properties: {
            id: { type: "string" },
            versionName: { type: "string" },
            versionCode: { type: "integer" },
            changelog: { type: "string", description: "更新日志，最长 4000 字" },
            fileSize: { type: "integer", description: "安装包字节数" },
            sha256: { type: "string" },
            minSdk: { type: ["integer", "null"] },
            forceUpdate: { type: "boolean", description: "是否强制更新" },
            minSupportedVersionCode: {
              type: ["integer", "null"],
              description: "低于该版本号的客户端视为必须升级",
            },
            channel: {
              type: "string",
              enum: ["stable", "beta"],
              description: "发布通道，客户端按通道取最新版本",
            },
            rolloutPercent: {
              type: "integer",
              description: "灰度放量百分比 0-100，100 表示全量",
            },
            status: { type: "string", enum: ["DRAFT", "PUBLISHED", "ARCHIVED"] },
            isCurrent: { type: "boolean", description: "是否为当前线上版本" },
            downloadCount: { type: "integer" },
            uploadedBy: { type: ["string", "null"], description: "admin 或 dev:<username>" },
            publishedAt: { type: ["string", "null"], format: "date-time" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        ApiKey: {
          type: "object",
          description: "开发者 API Key 记录，明文仅在创建响应中返回一次",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            prefix: { type: "string", description: "明文前缀，如 ak_3f9c" },
            scope: { type: "string", enum: ["FULL", "READ"], description: "FULL 可读写，READ 仅可查询" },
            appId: {
              type: ["string", "null"],
              description: "限定的应用 ID；为空表示可访问全部可访问应用",
            },
            appName: { type: ["string", "null"], description: "限定应用的名称" },
            expiresAt: {
              type: ["string", "null"],
              format: "date-time",
              description: "到期时间；为空表示永久有效",
            },
            createdAt: { type: "string", format: "date-time" },
            lastUsedAt: { type: ["string", "null"], format: "date-time" },
            revokedAt: { type: ["string", "null"], format: "date-time" },
          },
        },
        SyncUpdateItem: {
          type: "object",
          description: "一站式同步中的单个更新项，字段与更新检查接口一致",
          properties: {
            packageName: { type: "string" },
            appName: { type: "string" },
            slug: { type: ["string", "null"] },
            iconUrl: { type: ["string", "null"] },
            installedVersionCode: { type: "integer" },
            hasUpdate: { type: "boolean" },
            forceUpdate: { type: "boolean" },
            reason: { type: ["string", "null"], enum: ["NOT_FOUND", null] },
            latest: {
              type: ["object", "null"],
              properties: {
                id: { type: "string" },
                versionName: { type: "string" },
                versionCode: { type: "integer" },
                changelog: { type: "string" },
                fileSize: { type: "integer" },
                sha256: { type: "string" },
                minSdk: { type: ["integer", "null"] },
                minSupportedVersionCode: { type: ["integer", "null"] },
                downloadUrl: { type: "string" },
                publishedAt: { type: ["string", "null"], format: "date-time" },
              },
            },
          },
        },
        PatchInfo: {
          type: "object",
          description: "增量补丁信息；available=false 时客户端应回退全量下载",
          properties: {
            available: { type: "boolean" },
            fromVersionCode: { type: "integer" },
            targetVersionCode: { type: "integer" },
            size: { type: "integer", description: "补丁字节数" },
            sha256: { type: "string", description: "补丁 SHA-256" },
            sourceSha256: { type: "string", description: "源安装包 SHA-256" },
            targetSha256: { type: "string", description: "目标安装包 SHA-256" },
            url: { type: "string", description: "带签名的补丁下载地址，30 分钟有效" },
            path: { type: "string" },
            expiresAt: { type: "integer" },
            reason: {
              type: ["string", "null"],
              enum: [
                "NO_SOURCE",
                "SOURCE_FILE_MISSING",
                "TARGET_FILE_MISSING",
                "PATCH_TOO_LARGE",
                null,
              ],
              description: "不可用原因，available=true 时为 null",
            },
          },
        },
        Health: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["ok", "degraded"] },
            checks: {
              type: "object",
              properties: {
                database: { type: "boolean", description: "数据库是否可连通" },
                storage: { type: "boolean", description: "存储目录是否可写" },
              },
            },
            uptime: { type: "integer", description: "进程运行秒数" },
            timestamp: { type: "string", format: "date-time" },
          },
        },
      },
    },
    paths: filterPaths(
      {
      "/api/public/apps": {
        get: {
          tags: ["public"],
          summary: "公开应用列表",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" }, description: "关键词" },
            { name: "category", in: "query", schema: { type: "string" } },
            { name: "tag", in: "query", schema: { type: "string" } },
            { name: "type", in: "query", schema: { type: "string" }, description: "分区标识" },
            {
              name: "sort",
              in: "query",
              description: "recent 按新版本发布时间倒序，编辑应用资料不会改变顺序",
              schema: { type: "string", enum: ["recent", "name", "downloads"] },
            },
          ],
          responses: {
            "200": {
              description: "应用列表",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      total: { type: "integer" },
                      items: { type: "array", items: { $ref: "#/components/schemas/AppCard" } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/public/apps/{slug}": {
        get: {
          tags: ["public"],
          summary: "应用详情",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "应用详情（含截图、当前版本与历史版本）" },
            "404": { description: "应用不存在或未公开", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          },
        },
      },
      "/api/public/apps/{slug}/releases": {
        get: {
          tags: ["public"],
          summary: "应用已发布版本列表",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "版本列表" } },
        },
      },
      "/api/public/releases/{id}/download-ticket": {
        get: {
          tags: ["public"],
          summary: "获取带签名的下载短链",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "下载地址与过期时间" } },
        },
      },
      "/api/download/{id}": {
        get: {
          tags: ["public"],
          summary: "下载 APK（支持 Range 断点续传）",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "expires", in: "query", required: true, schema: { type: "string" } },
            { name: "signature", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "APK 文件流" },
            "206": { description: "断点续传片段" },
            "410": { description: "签名已过期" },
          },
        },
      },
      "/api/public/releases/{id}/patch": {
        get: {
          tags: ["update"],
          summary: "查询增量补丁信息（OTA）",
          description:
            "按目标版本与来源版本生成或复用补丁，返回补丁大小、SHA-256 与签名下载地址。首次请求会即时构建（耗时与安装包体积相关），之后命中缓存。返回 available=false 时应直接走全量下载：NO_SOURCE 表示没有可用的来源版本，SOURCE_FILE_MISSING / TARGET_FILE_MISSING 表示安装包文件缺失，PATCH_TOO_LARGE 表示补丁不划算。",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "目标版本 ID，取自更新检查结果的 latest.id",
            },
            {
              name: "from",
              in: "query",
              required: true,
              schema: { type: "integer" },
              description: "本机已安装的 versionCode",
            },
          ],
          responses: {
            "200": {
              description: "补丁信息",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/PatchInfo" } },
              },
            },
            "400": {
              description: "缺少有效的来源版本号",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          },
        },
      },
      "/api/patch/{id}": {
        get: {
          tags: ["update"],
          summary: "下载增量补丁（支持 Range 断点续传）",
          description:
            "补丁二进制流，格式为 ASPT1：魔数 5 字节 + 旧包大小 u64 + 新包大小 u64 + 记录序列（0x01 COPY 旧偏移 u64 + 长度 u32；0x02 INSERT 长度 u32 + 内容）。签名绑定版本与来源版本，30 分钟有效。",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "from", in: "query", required: true, schema: { type: "integer" } },
            { name: "exp", in: "query", required: true, schema: { type: "integer" } },
            { name: "sig", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "补丁文件流" },
            "206": { description: "断点续传片段" },
            "404": { description: "补丁文件不存在，请重新全量下载" },
            "410": { description: "签名已过期" },
          },
        },
      },
      "/api/update/check": {
        get: {
          tags: ["update"],
          summary: "按包名与版本号检查更新",
          description:
            "公开接口，供应用内置检查更新；返回最新的已发布版本（私有应用不进入前台列表但仍可更新）。latest.id 可用于查询增量补丁（GET /api/public/releases/{id}/patch?from=当前版本号）。单 IP 每分钟最多 120 次，超出返回 429。downloadUrl 为 30 分钟有效的签名直链。channel 缺省为 stable；灰度版本按 deviceId 稳定分桶，未带 deviceId 时不推送灰度版本。",
          parameters: [
            { name: "packageName", in: "query", required: true, schema: { type: "string" } },
            { name: "versionCode", in: "query", required: true, schema: { type: "integer" } },
            {
              name: "channel",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["stable", "beta"] },
              description: "发布通道，缺省 stable；beta 无版本时回落到 stable",
            },
            {
              name: "deviceId",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "设备唯一标识，用于灰度分桶，建议传稳定的安装 ID",
            },
          ],
          responses: {
            "200": {
              description: "hasUpdate / forceUpdate / latest 下载信息",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      hasUpdate: { type: "boolean" },
                      forceUpdate: { type: "boolean" },
                      reason: { type: ["string", "null"], enum: ["NOT_FOUND", null] },
                      latest: {
                        type: ["object", "null"],
                        properties: {
                          id: { type: "string", description: "版本 ID，用于查询增量补丁" },
                          versionName: { type: "string" },
                          versionCode: { type: "integer" },
                          changelog: { type: "string" },
                          fileSize: { type: "integer" },
                          sha256: { type: "string" },
                          minSdk: { type: ["integer", "null"] },
                          minSupportedVersionCode: { type: ["integer", "null"] },
                          downloadUrl: { type: "string" },
                          publishedAt: { type: ["string", "null"], format: "date-time" },
                        },
                      },
                    },
                  },
                },
              },
            },
            "429": {
              description: "同一 IP 每分钟超过 120 次请求",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          },
        },
      },
      "/api/health": {
        get: {
          tags: ["ops"],
          summary: "健康检查",
          description:
            "检查数据库连通性与存储目录可写权限，正常返回 200，异常返回 503；响应禁用缓存，适合监控与部署探活。",
          responses: {
            "200": {
              description: "服务正常",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Health" } } },
            },
            "503": {
              description: "服务降级（数据库或存储目录异常）",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Health" } } },
            },
          },
        },
      },
      "/api/client/sync": {
        post: {
          tags: ["client"],
          summary: "一站式客户端同步（推荐）",
          description:
            "一次请求完成三件事：写入设备版本快照、根据版本变化推导安装/更新事件、批量返回全部可更新应用。接入本接口后无需再调用 GET /api/update/check、POST /api/analytics/install 与 POST /api/analytics/devices。设备标识推荐 aid:<ANDROID_ID>，服务端按 aid: > 可用 MAC > 其他 ID 归一。设备首次接入只写快照不推导事件；单 IP 每分钟最多 60 次，超出返回 429。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  anyOf: [{ required: ["deviceId"] }, { required: ["deviceMac"] }],
                  properties: {
                    deviceId: {
                      type: "string",
                      minLength: 8,
                      maxLength: 64,
                      description: "设备持久标识，推荐 aid:<ANDROID_ID>；服务端按 aid: > 可用 MAC > 其他 ID 生成统一设备键",
                    },
                    deviceMac: {
                      type: "string",
                      description: "设备硬件 MAC，仅作附加属性与兜底；随机或占位地址会被忽略",
                      pattern: "^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$",
                    },
                    self: {
                      type: "object",
                      description: "商店自身包名与版本号",
                      properties: {
                        packageName: { type: "string" },
                        versionCode: { type: "integer", minimum: 0 },
                      },
                    },
                    installed: {
                      type: "array",
                      maxItems: 200,
                      description: "本机已安装的仓库应用，需排除商店自身",
                      items: {
                        type: "object",
                        required: ["packageName", "versionCode"],
                        properties: {
                          packageName: { type: "string" },
                          versionCode: { type: "integer", minimum: 1 },
                        },
                      },
                    },
                    deviceModel: { type: "string" },
                    osVersion: { type: "string" },
                    channel: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "同步结果：self、updates、unknown 与 reported",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      serverTime: { type: "string", format: "date-time" },
                      self: { $ref: "#/components/schemas/SyncUpdateItem" },
                      updates: { type: "array", items: { $ref: "#/components/schemas/SyncUpdateItem" } },
                      unknown: { type: "array", items: { type: "string" } },
                      reported: {
                        type: "object",
                        properties: {
                          snapshot: { type: "integer" },
                          installs: { type: "integer" },
                          updates: { type: "integer" },
                        },
                      },
                    },
                  },
                },
              },
            },
            "400": {
              description: "deviceId 非法、installed 不是数组，或 installed 与 self 均为空",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
            "429": {
              description: "同一 IP 每分钟超过 60 次同步",
              headers: { "Retry-After": { $ref: "#/components/headers/RetryAfter" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          },
        },
      },
      "/api/analytics/install": {
        post: {
          tags: ["analytics"],
          summary: "安装/更新上报（可选）",
          description:
            "客户端在安装或更新完成后调用，用于统计首次安装、更新、设备与系统分布；未接入时仅统计下载。带设备标识时同一设备同一版本 24 小时内重复上报自动去重，无标识时按 IP + 型号在 5 分钟内去重。单 IP 每分钟最多 30 次，超出返回 429。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["packageName", "versionCode", "installType"],
                  properties: {
                    packageName: { type: "string" },
                    versionCode: { type: "integer" },
                    installType: { type: "string", enum: ["install", "update"] },
                    deviceId: {
                      type: "string",
                      description: "设备持久标识，推荐 aid:<ANDROID_ID>；提供 deviceMac 时可省略",
                      maxLength: 64,
                    },
                    deviceMac: {
                      type: "string",
                      description: "设备硬件 MAC，仅作兜底；随机或占位地址会被忽略",
                      pattern: "^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$",
                    },
                    deviceModel: { type: "string" },
                    osVersion: { type: "string" },
                    channel: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "上报成功：{ ok: true }" },
            "400": {
              description: "参数缺失或 installType 非法",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
            "404": {
              description: "包名未匹配到应用",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
            "429": {
              description: "同一 IP 每分钟超过 30 次上报",
              headers: { "Retry-After": { $ref: "#/components/headers/RetryAfter" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          },
        },
      },
      "/api/analytics/devices": {
        post: {
          tags: ["analytics"],
          summary: "设备版本快照上报（可选）",
          description:
            "客户端启动扫描本机已安装的仓库应用后批量上报包名与版本号，用于统计每个历史版本当前还有多少设备在用；同一设备同一应用只保留一条记录。单 IP 每分钟最多 60 次，超出返回 429。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["apps"],
                  anyOf: [{ required: ["deviceId"] }, { required: ["deviceMac"] }],
                  properties: {
                    deviceId: {
                      type: "string",
                      minLength: 8,
                      maxLength: 64,
                      description: "设备持久标识，推荐 aid:<ANDROID_ID>，与安装上报保持一致",
                    },
                    deviceMac: {
                      type: "string",
                      description: "设备硬件 MAC，仅作兜底；提供时服务端仍按 aid > MAC 选键",
                      pattern: "^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$",
                    },
                    apps: {
                      type: "array",
                      maxItems: 200,
                      items: {
                        type: "object",
                        required: ["packageName", "versionCode"],
                        properties: {
                          packageName: { type: "string" },
                          versionCode: { type: "integer", minimum: 1 },
                        },
                      },
                    },
                    deviceModel: { type: "string" },
                    osVersion: { type: "string" },
                    channel: { type: "string" },
                    client: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "上报成功：{ ok: true, reported, matched }",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean" },
                      reported: { type: "integer" },
                      matched: { type: "integer" },
                    },
                  },
                },
              },
            },
            "400": {
              description: "参数缺失或 apps 中没有有效记录",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
            "429": {
              description: "同一 IP 每分钟超过 60 次上报",
              headers: { "Retry-After": { $ref: "#/components/headers/RetryAfter" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          },
        },
      },
      "/api/apk-upload": {
        post: {
          tags: ["upload"],
          summary: "初始化或恢复 APK 分片上传",
          description:
            "把 APK 切成 5 MB 分片，服务端按分片 SHA-256 落盘并记录完成凭证。传入 uploadId 时校验文件名、大小一致后返回已完成分片，客户端只补传缺失部分。需要管理员会话 Cookie，或开发者 Cookie / Bearer API Key。单 IP 每分钟最多 30 次。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["filename", "fileSize"],
                  properties: {
                    filename: { type: "string", maxLength: 200 },
                    fileSize: { type: "integer", minimum: 1, description: "APK 总字节数" },
                    chunkSize: {
                      type: "integer",
                      description: "分片大小，默认 5 MB，允许 1–16 MB",
                    },
                    sha256: {
                      type: "string",
                      pattern: "^[0-9a-fA-F]{64}$",
                      description: "可选，整文件摘要；合并时会再次校验",
                    },
                    uploadId: {
                      type: "string",
                      description: "续传时传上次的会话 ID；失效会自动新建",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "会话状态",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      uploadId: { type: "string" },
                      filename: { type: "string" },
                      fileSize: { type: "integer" },
                      chunkSize: { type: "integer" },
                      totalChunks: { type: "integer" },
                      received: { type: "array", items: { type: "integer" } },
                      uploadedBytes: { type: "integer" },
                    },
                  },
                },
              },
            },
            "400": { description: "参数非法或文件信息与续传会话不一致" },
            "401": { description: "未登录或凭据无效" },
            "413": { description: "APK 超过站点配置的上传上限" },
            "429": {
              description: "同一 IP 每分钟超过 30 次",
              headers: { "Retry-After": { $ref: "#/components/headers/RetryAfter" } },
            },
          },
        },
      },
      "/api/apk-upload/{id}": {
        get: {
          tags: ["upload"],
          summary: "查询分片上传进度",
          description: "返回 received 分片下标与已上传字节数，用于断点续传。",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "会话状态，字段同初始化接口" },
            "403": { description: "会话属于其他账号" },
            "404": { description: "会话不存在或已过期" },
          },
        },
        delete: {
          tags: ["upload"],
          summary: "放弃分片上传",
          description: "删除会话目录与全部分片，释放磁盘。",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "已删除：{ ok: true }" },
            "403": { description: "会话属于其他账号" },
            "404": { description: "会话不存在或已过期" },
          },
        },
      },
      "/api/apk-upload/{id}/chunks/{index}": {
        put: {
          tags: ["upload"],
          summary: "上传单个分片",
          description:
            "请求体为分片二进制，需与声明的分片大小完全一致；X-Chunk-Sha256 为客户端计算的摘要，服务端会重新计算比对。相同内容重复上传幂等，不同内容返回 409。单 IP 每分钟最多 600 次。",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            {
              name: "index",
              in: "path",
              required: true,
              schema: { type: "integer", minimum: 0 },
              description: "从 0 开始的分片下标",
            },
            {
              name: "X-Chunk-Sha256",
              in: "header",
              required: false,
              schema: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
              description: "分片 SHA-256，缺省时服务端自行计算",
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/octet-stream": { schema: { type: "string", format: "binary" } },
            },
          },
          responses: {
            "200": { description: "最新会话状态（received / uploadedBytes）" },
            "400": { description: "下标越界、分片大小或摘要不符" },
            "409": { description: "该分片已存在不同内容，需要重新开始上传" },
            "413": { description: "分片体积超过上限" },
            "429": { description: "同一 IP 每分钟超过 600 次" },
          },
        },
      },
      "/api/apk-upload/{id}/complete": {
        post: {
          tags: ["upload"],
          summary: "合并分片并解析 APK",
          description:
            "按顺序合并全部分片，校验整文件大小与 SHA-256，再复用暂存解析流程。缺少分片时返回 400，details.missing 给出需要补传的下标。成功返回的 token 可直接用于发布接口的 staged 提交。",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "暂存结果：token、parsed、icons、screenshots",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      token: { type: "string" },
                      parsed: {
                        type: "object",
                        properties: {
                          packageName: { type: "string" },
                          versionCode: { type: "integer" },
                          versionName: { type: "string" },
                          minSdk: { type: ["integer", "null"] },
                          fileSize: { type: "integer" },
                          sha256: { type: "string" },
                        },
                      },
                      icons: { type: "array", items: { type: "object" } },
                      screenshots: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
            "400": {
              description: "分片缺失（details.missing）、整文件摘要不符或分片大小不符",
            },
            "409": { description: "同一会话正在合并中" },
            "422": { description: "不是有效 APK 或解析失败" },
          },
        },
      },
      "/api/analytics/pageview": {
        post: {
          tags: ["analytics"],
          summary: "页面浏览上报",
          description:
            "由前台页面信标自动调用，记录 PV/UV、来源域名与渠道；爬虫 UA 会被忽略。单 IP 每分钟最多 60 次，超出返回 429。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["path"],
                  properties: {
                    path: { type: "string" },
                    appId: { type: "string" },
                    channel: { type: "string" },
                    referrer: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "204": { description: "已记录" },
            "400": { description: "path 缺失" },
            "429": {
              description: "同一 IP 每分钟超过 60 次上报",
              headers: { "Retry-After": { $ref: "#/components/headers/RetryAfter" } },
            },
          },
        },
      },
      "/api/auth/login": {
        post: {
          tags: ["admin"],
          summary: "统一登录（管理员 / 开发者）",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["username", "password"],
                  properties: { username: { type: "string" }, password: { type: "string" } },
                },
              },
            },
          },
          responses: {
            "200": { description: "登录成功，返回 role 与 redirectTo，并下发 appstore_session Cookie" },
            "401": { description: "账号或密码错误" },
            "403": { description: "开发者账号已停用" },
            "429": { description: "失败次数过多，已限流" },
          },
        },
      },
      "/api/auth/logout": {
        post: { tags: ["admin"], summary: "统一退出登录", responses: { "200": { description: "已清除会话 Cookie" } } },
      },
      "/api/auth/password": {
        post: {
          tags: ["admin"],
          summary: "修改当前账号密码（按角色区分）",
          security: [{ sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["currentPassword", "newPassword"],
                  properties: {
                    currentPassword: { type: "string" },
                    newPassword: { type: "string", minLength: 8 },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "修改成功" }, "401": { description: "当前密码错误或未登录" } },
        },
      },
      "/api/admin/apps": {
        get: {
          tags: ["admin"],
          summary: "后台应用列表（含草稿与私有）",
          security: [{ sessionCookie: [] }],
          responses: { "200": { description: "全部应用" }, "401": { description: "未登录" } },
        },
        post: {
          tags: ["admin"],
          summary: "创建应用",
          security: [{ sessionCookie: [] }],
          responses: { "201": { description: "创建成功" }, "400": { description: "字段不合法" } },
        },
      },
      "/api/admin/recommendations": {
        get: {
          tags: ["admin"],
          summary: "三个榜单的槽位与可选应用",
          security: [{ sessionCookie: [] }],
          responses: { "200": { description: "精品推荐、热门榜单、编辑精选与公开应用选项" }, "403": { description: "无管理员权限" } },
        },
        put: {
          tags: ["admin"],
          summary: "保存指定榜单的人工排序",
          description: "body 为 { list: FEATURED|HOT|EDITOR, appIds }，留空位置由算法补齐。",
          security: [{ sessionCookie: [] }],
          responses: { "200": { description: "保存后的推荐位" }, "400": { description: "参数不合法" } },
        },
      },
      "/api/admin/recommendations/smart": {
        post: {
          tags: ["admin"],
          summary: "潮汐指数智能排榜",
          description:
            "按平台自研 TideScore 计算榜单：口碑 35、热度 20、动能 20、新鲜 10、置顶 10、转化 5，并对同一分类最多取 2 席。mode=fill 保留人工槽位只补空位，mode=replace 整榜重排。写入方式与手动保存一致，不影响应用更新时间。",
          security: [{ sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    list: { type: "string", enum: ["FEATURED", "HOT", "EDITOR"], default: "FEATURED" },
                    mode: { type: "string", enum: ["fill", "replace"], default: "fill" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "保存后的槽位与本次入选应用（含各维度分数）" },
            "400": { description: "参数不合法或榜单位数不符" },
            "403": { description: "无管理员权限" },
          },
        },
      },
      "/api/public/rankings": {
        get: {
          tags: ["public"],
          summary: "公开榜单（精品推荐 / 热门榜单 / 编辑精选）",
          description:
            "供 APP 客户端读取。list 缺省 FEATURED；EDITOR 即「编辑精选」栏目。仅返回公开应用，长度固定为榜单配置位数，不足时少于位数。",
          parameters: [
            {
              name: "list",
              in: "query",
              schema: { type: "string", enum: ["FEATURED", "HOT", "EDITOR"], default: "FEATURED" },
            },
          ],
          responses: {
            "200": { description: "榜单标题、说明与应用卡片列表" },
            "400": { description: "list 取值不合法" },
          },
        },
      },
      "/api/admin/apps/{id}": {
        put: {
          tags: ["admin"],
          summary: "更新应用",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "更新成功" } },
        },
        delete: {
          tags: ["admin"],
          summary: "删除应用及其文件",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "204": { description: "已删除" } },
        },
      },
      "/api/admin/apps/{id}/releases": {
        get: {
          tags: ["admin"],
          summary: "后台版本列表（含草稿与已归档）",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": {
              description: "按创建时间倒序的版本列表",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      releases: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Release" },
                      },
                    },
                  },
                },
              },
            },
            "401": { description: "未登录" },
          },
        },
        post: {
          tags: ["admin"],
          summary: "上传 APK 创建版本草稿",
          description:
            "请求体为 APK 二进制流，X-Version-Changelog 头可携带 URL 编码的更新日志。查询参数：overwrite=1 覆盖同版本号，publish=1 上传后立即发布，forceUpdate=1 标记强制更新，minSupportedVersionCode=N 设置最低支持版本号。",
          security: [{ sessionCookie: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "overwrite", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "publish", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "forceUpdate", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "minSupportedVersionCode", in: "query", schema: { type: "integer", minimum: 1 } },
          ],
          responses: { "201": { description: "草稿与解析结果" }, "409": { description: "版本号已存在" } },
        },
      },
      "/api/admin/releases/{id}": {
        patch: {
          tags: ["admin"],
          summary: "修改版本更新日志 / 强制更新 / 最低支持版本 / 通道与放量",
          description:
            "只改元信息，不动安装包与发布状态；字段缺省表示保持原值，minSupportedVersionCode 传 null 表示清除限制，且不能高于该版本自身版本号。channel 支持 stable 与 beta，rolloutPercent 为 0-100 的整数。",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    changelog: { type: "string", maxLength: 4000 },
                    forceUpdate: { type: "boolean" },
                    minSupportedVersionCode: { type: ["integer", "null"], minimum: 1 },
                    channel: { type: "string", enum: ["stable", "beta"] },
                    rolloutPercent: { type: "integer", minimum: 0, maximum: 100 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "更新后的版本记录",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { release: { $ref: "#/components/schemas/Release" } },
                  },
                },
              },
            },
            "400": { description: "字段类型非法、无可更新字段或版本号越界" },
            "404": { description: "版本不存在" },
          },
        },
        delete: {
          tags: ["admin"],
          summary: "删除历史版本",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "204": { description: "已删除" }, "400": { description: "当前版本不能删除" } },
        },
      },
      "/api/admin/apps/{id}/screenshots": {
        patch: {
          tags: ["admin"],
          summary: "重排应用截图顺序",
          description:
            "order 必须是当前全部截图索引的完整排列，例如 [2,0,1] 表示把第 3 张移到最前。POST 追加（multipart file 字段）、DELETE?index=N 删除。",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["order"],
                  properties: {
                    order: { type: "array", items: { type: "integer", minimum: 0 } },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "重排后的截图地址",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { screenshots: { type: "array", items: { type: "string" } } },
                  },
                },
              },
            },
            "400": { description: "order 缺项、重复或索引越界" },
          },
        },
      },
      "/api/admin/releases/{id}/publish": {
        post: { tags: ["admin"], summary: "发布并设为当前版本", security: [{ sessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "已发布" } } },
      },
      "/api/admin/releases/{id}/archive": {
        post: { tags: ["admin"], summary: "归档版本", security: [{ sessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "已归档" } } },
      },
      "/api/admin/releases/{id}/set-current": {
        post: { tags: ["admin"], summary: "切换当前版本（回滚）", security: [{ sessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "已切换" } } },
      },
      "/api/dev/apps": {
        get: {
          tags: ["dev"],
          summary: "开发者应用列表（仅本人）",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          responses: { "200": { description: "本人的应用列表" }, "401": { description: "未登录或 Key 无效" } },
        },
        post: {
          tags: ["dev"],
          summary: "开发者创建应用",
          description:
            "type 必须是后台「分区管理」中已存在且启用的分区 key（如 ANDROID / WEB），否则返回「所选分区不存在或已停用」；category 是应用分类，与 type 相互独立，可自定义。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          responses: { "201": { description: "创建成功" }, "400": { description: "字段不合法或分区不存在" }, "403": { description: "无开发者权限" } },
        },
      },
      "/api/dev/apps/{id}": {
        put: {
          tags: ["dev"],
          summary: "更新本人的应用",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "更新成功" }, "403": { description: "无权访问该应用" } },
        },
        delete: {
          tags: ["dev"],
          summary: "删除本人的应用",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "204": { description: "已删除" }, "403": { description: "无权访问该应用" } },
        },
      },
      "/api/dev/apps/{id}/collaborators": {
        get: {
          tags: ["dev"],
          summary: "应用协作者列表",
          description: "归属者、编辑者与只读协作者均可查看。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "协作者列表" }, "403": { description: "无权访问该应用" } },
        },
        post: {
          tags: ["dev"],
          summary: "添加或更新协作者（仅应用归属者）",
          description: "developer 可传开发者 ID 或用户名；role 为 EDITOR（可编辑）或 VIEWER（只读），缺省 EDITOR。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["developer"],
                  properties: {
                    developer: { type: "string" },
                    role: { type: "string", enum: ["EDITOR", "VIEWER"], default: "EDITOR" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "已添加或更新" }, "403": { description: "非归属者或开发者已停用" } },
        },
        delete: {
          tags: ["dev"],
          summary: "移除协作者（仅应用归属者）",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "developer", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: { "204": { description: "已移除" }, "403": { description: "非归属者" } },
        },
      },
      "/api/admin/apps/{id}/collaborators": {
        get: {
          tags: ["admin"],
          summary: "查询应用协作者",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "协作者列表" } },
        },
        post: {
          tags: ["admin"],
          summary: "添加或更新应用协作者",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "201": { description: "已添加或更新" }, "400": { description: "参数不合法" } },
        },
        delete: {
          tags: ["admin"],
          summary: "移除应用协作者",
          security: [{ sessionCookie: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "developer", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: { "204": { description: "已移除" } },
        },
      },
      "/api/dev/apps/{id}/releases": {
        get: {
          tags: ["dev"],
          summary: "本人应用的版本列表（含草稿与已归档）",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": {
              description: "按创建时间倒序的版本列表",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      releases: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Release" },
                      },
                    },
                  },
                },
              },
            },
            "403": { description: "无权访问该应用" },
          },
        },
        post: {
          tags: ["dev"],
          summary: "上传 APK 创建版本（默认直接发布）",
          description:
            "请求体为 APK 二进制流，X-Version-Changelog 头可携带 URL 编码的更新日志。查询参数：publish=0 仅建草稿（缺省发布），overwrite=1 覆盖同版本号，forceUpdate=1 标记强制更新，minSupportedVersionCode=N 设置最低支持版本号。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "publish", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "overwrite", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "forceUpdate", in: "query", schema: { type: "string", enum: ["0", "1"] } },
            { name: "minSupportedVersionCode", in: "query", schema: { type: "integer", minimum: 1 } },
          ],
          responses: { "201": { description: "草稿与解析结果" }, "409": { description: "版本号已存在" } },
        },
      },
      "/api/dev/apps/{id}/screenshots": {
        patch: {
          tags: ["dev"],
          summary: "重排本人应用截图顺序",
          description:
            "order 必须是当前全部截图索引的完整排列，例如 [2,0,1]。POST 追加（multipart file 字段）、DELETE?index=N 删除。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["order"],
                  properties: {
                    order: { type: "array", items: { type: "integer", minimum: 0 } },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "重排后的截图地址",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { screenshots: { type: "array", items: { type: "string" } } },
                  },
                },
              },
            },
            "400": { description: "order 缺项、重复或索引越界" },
          },
        },
      },
      "/api/dev/releases/{id}": {
        patch: {
          tags: ["dev"],
          summary: "修改版本更新日志 / 强制更新 / 最低支持版本",
          description:
            "字段缺省表示保持原值；minSupportedVersionCode 传 null 清除限制，且不能高于该版本自身版本号。",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    changelog: { type: "string", maxLength: 4000 },
                    forceUpdate: { type: "boolean" },
                    minSupportedVersionCode: { type: ["integer", "null"], minimum: 1 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "更新后的版本记录",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { release: { $ref: "#/components/schemas/Release" } },
                  },
                },
              },
            },
            "400": { description: "字段类型非法、无可更新字段或版本号越界" },
            "403": { description: "该版本不属于本人应用" },
          },
        },
        delete: {
          tags: ["dev"],
          summary: "删除本人的历史版本",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "204": { description: "已删除" }, "400": { description: "当前版本不能删除" } },
        },
      },
      "/api/dev/api-keys": {
        get: {
          tags: ["dev"],
          summary: "列出本人持有的 API Key",
          description: "只能使用登录会话调用，Bearer Key 会被拒绝。",
          security: [{ sessionCookie: [] }],
          responses: {
            "200": {
              description: "Key 列表，不含明文",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      keys: { type: "array", items: { $ref: "#/components/schemas/ApiKey" } },
                    },
                  },
                },
              },
            },
            "403": { description: "使用了 API Key 调用" },
          },
        },
        post: {
          tags: ["dev"],
          summary: "签发 API Key",
          description:
            "明文 Key 仅在本次响应返回一次，请立即保存；单个开发者最多 10 枚有效 Key。scope 缺省为 FULL，READ 只能调用查询接口。appId 可限定只能操作某个应用，expiresAt 可设置到期时间；带应用范围的 Key 不能创建应用、上传创建用安装包或修改账号资料。",
          security: [{ sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name"],
                  properties: {
                    name: { type: "string", maxLength: 32 },
                    scope: { type: "string", enum: ["FULL", "READ"], default: "FULL" },
                    appId: {
                      type: ["string", "null"],
                      description: "限定应用 ID；需为归属本人或可编辑协作的应用",
                    },
                    expiresAt: {
                      type: ["string", "null"],
                      format: "date-time",
                      description: "到期时间，必须晚于当前时间；为空表示永久有效",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "明文 Key 与记录信息",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      key: { type: "string", description: "明文 Key，仅返回一次" },
                      apiKey: { $ref: "#/components/schemas/ApiKey" },
                    },
                  },
                },
              },
            },
            "400": { description: "备注为空或有效 Key 已达上限" },
          },
        },
      },
      "/api/dev/api-keys/{id}": {
        delete: {
          tags: ["dev"],
          summary: "吊销 API Key",
          description: "吊销后立即失效；重复吊销保持幂等。",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "204": { description: "已吊销" }, "404": { description: "Key 不存在" } },
        },
      },
      "/api/dev/api-keys/{id}/rotate": {
        post: {
          tags: ["dev"],
          summary: "轮换 API Key",
          description:
            "仅支持登录会话调用。旧 Key 立即吊销，新 Key 继承相同的权限范围、应用范围与到期时间，明文仅返回一次。",
          security: [{ sessionCookie: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": {
              description: "新明文 Key 与记录信息",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      key: { type: "string", description: "新明文 Key，仅返回一次" },
                      apiKey: { $ref: "#/components/schemas/ApiKey" },
                    },
                  },
                },
              },
            },
            "400": { description: "Key 已吊销或已过期" },
            "403": { description: "使用 API Key 调用" },
            "404": { description: "Key 不存在" },
          },
        },
      },
      "/api/dev/profile": {
        get: {
          tags: ["dev"],
          summary: "开发者资料",
          security: [{ sessionCookie: [] }, { bearerApiKey: [] }],
          responses: { "200": { description: "当前开发者资料" }, "401": { description: "未登录或 Key 无效" } },
        },
      },
    },
      role,
    ),
  };

  const format = new URL(request.url).searchParams.get("format");
  const accept = request.headers.get("accept") ?? "";
  const wantsHtml = format !== "json" && (format === "html" || accept.includes("text/html"));

  if (wantsHtml) {
    return new Response(renderOpenApiHtml(spec as unknown as Record<string, unknown>, base), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        Vary: "X-Forwarded-Host, X-Forwarded-Proto, Host",
      },
    });
  }

  return Response.json(spec, {
    headers: {
      "Cache-Control": "no-store",
      Vary: "X-Forwarded-Host, X-Forwarded-Proto, Host",
    },
  });
}
