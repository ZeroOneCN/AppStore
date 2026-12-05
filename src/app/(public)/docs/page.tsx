import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CodeTabs, type CodeTab } from "@/components/code-tabs";
import { DocsToc } from "@/components/docs-toc";
import { getRequestOrigin } from "@/server/http/base-url";

/** 文档目录 */
const TOC = [
  { id: "overview", label: "概述" },
  { id: "quick-start", label: "快速开始" },
  { id: "sync-api", label: "一站式同步（推荐）" },
  { id: "check-api", label: "更新检查接口" },
  { id: "response", label: "响应字段" },
  { id: "semantics", label: "更新语义" },
  { id: "examples", label: "多语言示例" },
  { id: "download", label: "下载与校验" },
  { id: "delta-update", label: "增量更新（OTA）" },
  { id: "install-report", label: "安装上报（单点）" },
  { id: "version-report", label: "版本扫描上报（单点）" },
  { id: "dev-api", label: "开发接口与脚本接入" },
  { id: "chunked-upload", label: "分片上传（断点续传）" },
  { id: "public-apis", label: "其他公开接口" },
  { id: "errors", label: "错误码与限流" },
  { id: "faq", label: "常见问题" },
];

/** 错误码说明 */
const ERROR_CODES = [
  { code: "VALIDATION_FAILED", status: "400", desc: "参数缺失或格式不正确" },
  { code: "UNAUTHORIZED", status: "401", desc: "需要登录的接口未携带有效会话" },
  { code: "FORBIDDEN", status: "403", desc: "账号无权限访问该资源" },
  { code: "NOT_FOUND", status: "404", desc: "应用不存在、未公开或包名不匹配" },
  { code: "LINK_EXPIRED", status: "410", desc: "下载签名已过期，请重新获取" },
  { code: "RATE_LIMITED", status: "429", desc: "请求过于频繁，稍后重试" },
  { code: "INTERNAL_ERROR", status: "500", desc: "服务器内部错误" },
];

/** 接口频率限制 */
const RATE_LIMITS = [
  ["POST /api/client/sync", "60 次 / 分钟 / IP", "一站式同步，超出返回 429，客户端下次启动重试"],
  ["GET /api/update/check", "120 次 / 分钟 / IP", "超出返回 429"],
  ["POST /api/analytics/install", "120 次 / 分钟 / IP", "超出返回 429，Retry-After 给出等待秒数"],
  ["POST /api/analytics/devices", "60 次 / 分钟 / IP", "超出返回 429，客户端下次启动重试"],
  ["POST /api/analytics/pageview", "60 次 / 分钟 / IP", "超出返回 429，前台信标自动丢弃"],
  ["POST /api/auth/login", "连续失败 5 次", "锁定 5 分钟，返回 429"],
];

/**
 * 生成多语言示例代码。
 * @param base 站点根地址
 * @returns 语言标签与代码
 */
function buildCodeTabs(base: string): CodeTab[] {
  return [
    {
      id: "curl",
      label: "cURL",
      code: `curl "${base}/api/update/check?packageName=com.example.app&versionCode=12"`,
    },
    {
      id: "java",
      label: "Java",
      code: `String url = BASE_URL + "/api/update/check?packageName="
    + context.getPackageName() + "&versionCode=" + BuildConfig.VERSION_CODE;

OkHttpClient client = new OkHttpClient();
Response response = client.newCall(new Request.Builder().url(url).build()).execute();
JSONObject json = new JSONObject(response.body().string());

if (json.optBoolean("hasUpdate")) {
    JSONObject latest = json.getJSONObject("latest");
    boolean force = json.optBoolean("forceUpdate");
    String apkUrl = latest.getString("downloadUrl");
    String sha256 = latest.getString("sha256");
    // 交给下载器处理；force=true 时禁止跳过更新
}`,
    },
    {
      id: "kotlin",
      label: "Kotlin",
      code: `val url = "$BASE_URL/api/update/check?packageName=" +
    context.packageName + "&versionCode=" + BuildConfig.VERSION_CODE

val body = OkHttpClient()
    .newCall(Request.Builder().url(url).build())
    .execute().body?.string().orEmpty()

val json = JSONObject(body)
if (json.optBoolean("hasUpdate")) {
    val latest = json.getJSONObject("latest")
    val force = json.getBoolean("forceUpdate")
    val apkUrl = latest.getString("downloadUrl")
    val sha256 = latest.getString("sha256")
    // 下载完成后校验 sha256，force=true 时禁止关闭更新弹窗
}`,
    },
    {
      id: "flutter",
      label: "Flutter",
      code: `final info = await PackageInfo.fromPlatform();
final uri = Uri.parse("$BASE_URL/api/update/check").replace(queryParameters: {
  "packageName": info.packageName,
  "versionCode": info.buildNumber,
});

final res = await http.get(uri);
final data = jsonDecode(res.body) as Map<String, dynamic>;
if (data["hasUpdate"] == true) {
  final latest = data["latest"] as Map<String, dynamic>;
  final force = data["forceUpdate"] as bool? ?? false;
  final url = latest["downloadUrl"] as String;
  final sha256 = latest["sha256"] as String;
  // 使用下载插件保存 APK，校验后再触发安装
}`,
    },
    {
      id: "react-native",
      label: "React Native",
      code: `import DeviceInfo from "react-native-device-info";

const url =
  BASE_URL +
  "/api/update/check?packageName=" +
  encodeURIComponent(DeviceInfo.getBundleId()) +
  "&versionCode=" +
  Number(DeviceInfo.getBuildNumber());

const res = await fetch(url);
const data = await res.json();

if (data.hasUpdate) {
  const { downloadUrl, sha256 } = data.latest;
  const force = Boolean(data.forceUpdate);
  // 下载完成后校验 sha256，force 为 true 时禁止跳过
}`,
    },
    {
      id: "node",
      label: "Node.js",
      code: `const base = "https://apps.example.com";
const query = new URLSearchParams({
  packageName: "com.example.app",
  versionCode: String(currentVersionCode),
});

const res = await fetch(base + "/api/update/check?" + query);
if (!res.ok) throw new Error("检查更新失败：" + res.status);

const data = await res.json();
if (data.hasUpdate) {
  console.log("新版本", data.latest.versionName, data.latest.downloadUrl);
  if (data.forceUpdate) {
    // 强制更新：限制核心功能
  }
}`,
    },
    {
      id: "python",
      label: "Python",
      code: `import requests

base = "https://apps.example.com"
resp = requests.get(
    base + "/api/update/check",
    params={"packageName": "com.example.app", "versionCode": current_version_code},
    timeout=10,
)
resp.raise_for_status()
data = resp.json()

if data.get("hasUpdate"):
    latest = data["latest"]
    print("新版本", latest["versionName"], latest["downloadUrl"])
    if data.get("forceUpdate"):
        pass  # 强制更新：引导用户立即升级`,
    },
    {
      id: "go",
      label: "Go",
      code: `package update

import (
    "encoding/json"
    "fmt"
    "net/http"
    "net/url"
)

type Latest struct {
    VersionName string \`json:"versionName"\`
    VersionCode int    \`json:"versionCode"\`
    DownloadURL string \`json:"downloadUrl"\`
    Sha256      string \`json:"sha256"\`
}

type Result struct {
    HasUpdate   bool   \`json:"hasUpdate"\`
    ForceUpdate bool   \`json:"forceUpdate"\`
    Latest      *Latest \`json:"latest"\`
}

func Check(base, pkg string, versionCode int) (*Result, error) {
    endpoint := base + "/api/update/check?" + url.Values{
        "packageName": {pkg},
        "versionCode": {fmt.Sprint(versionCode)},
    }.Encode()

    resp, err := http.Get(endpoint)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()

    var result Result
    if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
        return nil, err
    }
    return &result, nil
}`,
    },
    {
      id: "csharp",
      label: "C#",
      code: `using System.Net.Http.Json;

public record Latest(
    string VersionName,
    int VersionCode,
    string DownloadUrl,
    string Sha256);

public record UpdateResult(
    bool HasUpdate,
    bool ForceUpdate,
    Latest? Latest);

var url = string.Concat(
    baseUrl,
    "/api/update/check?packageName=",
    Uri.EscapeDataString(packageName),
    "&versionCode=",
    versionCode);

var result = await http.GetFromJsonAsync<UpdateResult>(url);
if (result is { HasUpdate: true, Latest: not null })
{
    var force = result.ForceUpdate;
    // 下载 Latest.DownloadUrl 并用 Latest.Sha256 校验
}`,
    },
  ];
}

/**
 * 文档数据区。
 * @param props.embedded 是否内嵌到开发者后台（不显示独立页头与目录）
 * @returns 文档内容
 */
async function DocsContent({ embedded = false }: { embedded?: boolean }) {
  await connection();

  const base = await getRequestOrigin();
  const tabs = buildCodeTabs(base);
  const checkUrl = `${base}/api/update/check`;

  return (
    <div
      className={
        embedded
          ? "min-w-0 xl:grid xl:grid-cols-[200px_minmax(0,1fr)] xl:gap-8"
          : "page-shell grid flex-1 gap-10 py-10 lg:grid-cols-[220px_minmax(0,1fr)]"
      }
    >
      <aside className={embedded ? "hidden xl:block" : "hidden lg:block"}>
        <div className="sticky top-24">
          <p className="text-[11px] font-medium tracking-[0.16em] text-ink-muted uppercase">目录</p>
          <DocsToc items={TOC} />
          {embedded ? null : (
            <Link href="/apps" className="btn-secondary mt-5 w-full">
              浏览应用
            </Link>
          )}
        </div>
      </aside>

      <div className="min-w-0 space-y-5">
        {embedded ? null : (
          <header>
            <p className="text-[11px] font-medium tracking-[0.18em] text-brand uppercase">开发者文档</p>
            <h1 className="mt-2 text-[32px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
              接入更新检查
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-neutral-600">
              在自己的应用内调用公开接口检查更新。接口无需登录，下载地址为带签名的临时链接；
              本文覆盖接口参数、响应语义、主流语言示例与常见问题。
            </p>
          </header>
        )}

        <section id="overview" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">概述</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            站点根地址为 <code className="rounded bg-black/[0.06] px-1.5 py-0.5 font-mono text-[12px] dark:bg-white/10">{base}</code>，
            公开接口以 GET 为主，响应体为 JSON。客户端只需在启动时调用一次
            <code className="rounded bg-black/[0.06] px-1.5 py-0.5 font-mono text-[12px] dark:bg-white/10">POST /api/client/sync</code>
            ，即可同时拿到更新结论与完成统计上报。
          </p>
          <p className="mt-2 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            调试时可在浏览器直接打开接口地址，页面会自动渲染带语法高亮的美化视图；
            程序调用仍拿到原始 JSON，追加 <code className="rounded bg-black/[0.06] px-1.5 py-0.5 font-mono text-[12px] dark:bg-white/10">?format=json</code>
            可强制返回原始内容。
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-black/[0.03] px-3.5 py-3 dark:bg-white/[0.05]">
              <p className="text-[11px] text-neutral-400">鉴权</p>
              <p className="mt-1 text-sm font-medium">公开接口，无需登录</p>
            </div>
            <div className="rounded-xl bg-black/[0.03] px-3.5 py-3 dark:bg-white/[0.05]">
              <p className="text-[11px] text-neutral-400">响应格式</p>
              <p className="mt-1 text-sm font-medium">application/json</p>
            </div>
          </div>
        </section>

        <section id="quick-start" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">快速开始</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            用一行命令验证接口是否可用：
          </p>
          <pre className="code-block mt-3">{`curl "${checkUrl}?packageName=com.example.app&versionCode=12"`}</pre>
          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 仅返回「已发布」的 Android 版本；草稿不会出现在结果中。</li>
            <li>· 私有应用不进入前台列表，但检查接口仍可用，便于上传者自行分发更新。</li>
            <li>· 包名必须与上传 APK 时解析出的包名一致，否则返回 404。</li>
            <li>· 同一 IP 每分钟最多 120 次请求，超出返回 429。</li>
          </ul>
        </section>

        <section id="sync-api" className="surface scroll-mt-24 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">一站式同步（推荐）</h2>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
              推荐接入
            </span>
          </div>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            把「本机已安装的应用与版本号」「商店自身版本」「设备信息」在一次请求里交给服务端，
            服务端返回全部更新结论，同时写入设备版本快照。接入这一个接口后，无需再单独调用
            更新检查、安装上报和版本扫描上报。
          </p>
          <pre className="code-block mt-3">{`POST ${base}/api/client/sync
Content-Type: application/json

{
  "deviceId": "aid:9774d56d682e549c",
  "deviceMac": "a4:2b:8c:4e:7a:1b",
  "self": { "packageName": "com.example.store", "versionCode": 4 },
  "installed": [
    { "packageName": "com.example.app", "versionCode": 12 },
    { "packageName": "com.example.player", "versionCode": 4 }
  ],
  "deviceModel": "Pixel 8",
  "osVersion": "Android 15",
  "channel": "appstore-client"
}`}</pre>

          <h3 className="mt-5 text-sm font-semibold">请求字段</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08]">
                  <th className="py-2 pr-4 font-medium">字段</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 pr-4 font-medium">必填</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["deviceId", "string", "是*", "设备持久标识，推荐 `aid:<ANDROID_ID>`；服务端优先级 aid > 可用 MAC > 其他持久 ID"],
                  ["deviceMac", "string", "否", "设备硬件 MAC，六段十六进制；仅作附加属性与兜底，取不到或为随机 MAC 时传空"],
                  ["self", "object", "否", "商店自身包名与版本号，用于检查商店自更新"],
                  ["installed", "array", "是*", "本机已安装的仓库应用，单次最多 200 条，需排除商店自身"],
                  ["installed[].packageName", "string", "是", "应用包名，未登记的包名会在 unknown 中返回"],
                  ["installed[].versionCode", "integer", "是", "本机当前安装版本号，需大于 0"],
                  ["deviceModel", "string", "否", "设备型号，用于设备分布统计"],
                  ["osVersion", "string", "否", "系统版本，用于系统分布统计"],
                  ["channel", "string", "否", "发布通道，stable 或 beta，缺省 stable；同时作为统计里的分发渠道标识"],
                ].map(([field, type, required, desc]) => (
                  <tr key={field} className="border-b border-black/[0.04] last:border-0 dark:border-white/[0.06]">
                    <td className="py-2 pr-4 font-mono text-xs">{field}</td>
                    <td className="py-2 pr-4 text-neutral-500 dark:text-neutral-400">{type}</td>
                    <td className="py-2 pr-4">{required}</td>
                    <td className="py-2 text-neutral-500 dark:text-neutral-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-neutral-400">* installed 与 self 至少提供一项；deviceId 与 deviceMac 至少提供一项（deviceId 至少 8 字符）。</p>
          <p className="mt-3 text-[12px] leading-5 text-neutral-500 dark:text-neutral-400">
            设备唯一性建议：Android 端读取 <code>Settings.Secure.ANDROID_ID</code> 生成
            <code>aid:&lt;ANDROID_ID&gt;</code> 并在本地持久化，卸载重装也不变；不要用 Wi-Fi MAC 当主键
            （Android 10+ 会按 SSID 随机化）。服务端对同步、安装上报与版本快照三个接口使用同一套
            <code>aid: &gt; 可用 MAC &gt; 其他持久 ID</code> 规则，第三方应用只要按同一约定上报即可获得同样的设备去重。
          </p>

          <h3 className="mt-5 text-sm font-semibold">响应示例</h3>
          <pre className="code-block mt-2">{`{
  "serverTime": "2026-12-02T12:00:00.000Z",
  "self": {
    "packageName": "com.example.store",
    "appName": "应用仓库",
    "installedVersionCode": 4,
    "hasUpdate": true,
    "forceUpdate": false,
    "reason": null,
    "latest": { "versionCode": 5, "versionName": "1.0.4", "downloadUrl": "…", "sha256": "…" }
  },
  "updates": [
    {
      "packageName": "com.example.app",
      "appName": "示例应用",
      "slug": "demo",
      "iconUrl": "/api/assets/icons/demo.png",
      "installedVersionCode": 12,
      "hasUpdate": true,
      "forceUpdate": true,
      "reason": null,
      "latest": { "versionCode": 14, "versionName": "2.2.0", "downloadUrl": "…", "sha256": "…" }
    }
  ],
  "unknown": ["com.example.removed"],
  "reported": { "snapshot": 2, "installs": 0, "updates": 1 }
}`}</pre>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· updates 只包含有更新的应用，强制更新排在前面；无更新的应用不返回，节省流量。</li>
            <li>· 每个更新项的字段与更新检查接口完全一致，可直接复用同一套解析逻辑。</li>
            <li>· unknown 是仓库中不存在的包名，客户端可据此清理本地安装记录。</li>
            <li>· reported 表示本次写入的设备快照条数与推导出的安装/更新事件数，仅供参考。</li>
            <li>· 设备首次接入时只写快照、不推导安装事件，避免把存量安装一次性刷成新装。</li>
            <li>· 设备标识推荐 `aid:&lt;ANDROID_ID&gt;`；服务端统一按键规则归一，早期随机 ID 会在同一型号与出口 IP 下自动归并成一台。</li>
            <li>· Android 6+ 的 Wi-Fi MAC 可能是 02:00:00:00:00:00 占位地址，Android 10+ 默认按 SSID 随机化，因此 MAC 只作兜底，不作为主键。</li>
            <li>· 单 IP 每分钟最多 60 次；客户端建议启动时调用一次，并做 20 秒以上本地缓存。</li>
          </ul>
        </section>

        <section id="check-api" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">更新检查接口（单点）</h2>
          <p className="mt-2 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            已接入一站式同步时无需单独调用；仅在只需检查单个应用或无法批量上报时使用。
          </p>
          <p className="mt-3 break-all rounded-xl bg-black/[0.03] px-3.5 py-2.5 font-mono text-[12px] dark:bg-white/[0.05]">
            GET {checkUrl}
          </p>

          <h3 className="mt-5 text-sm font-semibold">请求参数</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.08] dark:border-white/10">
                  <th className="py-2 pr-4 font-medium">参数</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 pr-4 font-medium">必填</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                <tr className="border-b border-black/[0.05] dark:border-white/[0.08]">
                  <td className="py-2.5 pr-4 font-mono text-[12px]">packageName</td>
                  <td className="py-2.5 pr-4">string</td>
                  <td className="py-2.5 pr-4">是</td>
                  <td className="py-2.5">应用包名，例如 com.example.app</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-[12px]">versionCode</td>
                  <td className="py-2.5 pr-4">integer</td>
                  <td className="py-2.5 pr-4">是</td>
                  <td className="py-2.5">当前安装包的 versionCode（不是 versionName）</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-[12px]">channel</td>
                  <td className="py-2.5 pr-4">string</td>
                  <td className="py-2.5 pr-4">否</td>
                  <td className="py-2.5">
                    <code>stable</code> 或 <code>beta</code>，缺省 stable；beta 通道没有版本时自动回落到 stable
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-[12px]">deviceId</td>
                  <td className="py-2.5 pr-4">string</td>
                  <td className="py-2.5 pr-4">否</td>
                  <td className="py-2.5">
                    设备持久标识，用于灰度放量分桶；未传时不推送灰度版本
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-[12px] leading-5 text-neutral-500 dark:text-neutral-400">
              灰度发布时，服务端按 <code>hash(应用 ID + deviceId) % 100</code> 分桶，
              同一台设备的结果恒定；放量比例由后台版本管理里的「发布策略」控制。
            </p>
          </div>
        </section>

        <section id="response" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">响应字段</h2>
          <p className="mt-2 text-[13px] text-neutral-500 dark:text-neutral-400">
            hasUpdate=false 时 latest 为 null，属于正常状态，可直接忽略。
          </p>
          <pre className="code-block mt-3">{`{
  "hasUpdate": true,
  "forceUpdate": false,
  "reason": null,
  "latest": {
    "versionName": "1.2.0",
    "versionCode": 12,
    "changelog": "修复导入崩溃\\n优化列表加载",
    "fileSize": 52428800,
    "sha256": "9f2c...e1",
    "minSdk": 24,
    "minSupportedVersionCode": 8,
    "downloadUrl": "${base}/api/download/xxx?exp=1730000000&sig=...",
    "publishedAt": "2026-11-26T08:00:00.000Z"
  }
}`}</pre>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.08] dark:border-white/10">
                  <th className="py-2 pr-4 font-medium">字段</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["hasUpdate", "boolean", "是否存在更高版本的正式发布"],
                  ["forceUpdate", "boolean", "是否强制更新，需禁止跳过"],
                  ["reason", "string | null", "服务端补充说明，例如命中了最低支持版本"],
                  ["latest.id", "string", "版本 ID，用于查询增量补丁与下载短链"],
                  ["latest.versionName", "string", "展示给用户的版本名"],
                  ["latest.versionCode", "integer", "用于比较的版本号"],
                  ["latest.changelog", "string", "更新日志，可能包含换行"],
                  ["latest.fileSize", "integer", "APK 字节数"],
                  ["latest.sha256", "string", "APK 的 SHA-256，下载后校验"],
                  ["latest.minSdk", "integer | null", "APK 解析出的最低 Android API"],
                  ["latest.minSupportedVersionCode", "integer | null", "低于该版本时标记为强制更新"],
                  ["latest.downloadUrl", "string", "带签名的下载地址，30 分钟有效"],
                  ["latest.publishedAt", "string", "发布时间（ISO 8601）"],
                ].map(([field, type, desc]) => (
                  <tr key={field} className="border-b border-black/[0.05] last:border-0 dark:border-white/[0.08]">
                    <td className="py-2.5 pr-4 font-mono text-[12px]">{field}</td>
                    <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{type}</td>
                    <td className="py-2.5">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="semantics" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">更新语义</h2>
          <ul className="mt-3 space-y-2 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            <li>
              <strong className="font-medium text-neutral-900 dark:text-neutral-100">普通更新</strong>
              ：hasUpdate=true 且 forceUpdate=false，可提示用户选择稍后更新。
            </li>
            <li>
              <strong className="font-medium text-neutral-900 dark:text-neutral-100">强制更新</strong>
              ：forceUpdate=true，或当前 versionCode 低于 latest.minSupportedVersionCode。
              应展示不可取消的提示，并在更新前限制核心功能。
            </li>
            <li>
              <strong className="font-medium text-neutral-900 dark:text-neutral-100">已是最新</strong>
              ：hasUpdate=false，无需任何提示。
            </li>
            <li>
              <strong className="font-medium text-neutral-900 dark:text-neutral-100">下载链接时效</strong>
              ：有效期 30 分钟，过期后请重新调用检查接口获取新链接，不要缓存下载地址。
            </li>
          </ul>
        </section>

        <section id="examples" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">多语言示例</h2>
          <p className="mt-2 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            以下示例均只做接口调用与结果判断，下载与安装请结合各平台方案实现。
          </p>
          <div className="mt-4">
            <CodeTabs tabs={tabs} />
          </div>
        </section>

        <section id="download" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">下载与校验</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            更新检查返回的 downloadUrl 已带签名，可直接下载；若需要自行构造下载地址，可先获取下载短链：
          </p>
          <pre className="code-block mt-3">{`GET ${base}/api/public/releases/{releaseId}/download-ticket`}</pre>
          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 下载响应头为 attachment，文件名为版本名。</li>
            <li>· 下载完成后计算 SHA-256，与 latest.sha256 比对，不一致时丢弃文件。</li>
            <li>· 签名过期返回 410 LINK_EXPIRED，重新调用检查接口即可。</li>
            <li>· 下载统计在成功响应下载文件时累计。</li>
          </ul>
        </section>

        <section id="delta-update" className="surface scroll-mt-24 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">增量更新（OTA）</h2>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
              省流量
            </span>
          </div>
          <p className="mt-2 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            服务端把「本机已安装版本」与「最新版本」做差分，生成只含差异的补丁；客户端下载补丁并与本地旧安装包合并，
            还原出完整的新安装包，流量通常只有全量包的一小部分。补丁按「应用 + 来源版本 + 目标版本」缓存，
            首次请求即时生成，之后直接命中缓存；任何一步不可用都请回退全量下载。
          </p>

          <h3 className="mt-5 text-sm font-semibold">调用流程</h3>
          <pre className="code-block mt-3">{`# 1. 检查更新，记录 latest.id、latest.sha256 与当前 versionCode
GET ${checkUrl}?packageName=com.example.app&versionCode=12

# 2. 查询「12 → 最新版本」是否有可用补丁
GET ${base}/api/public/releases/{latest.id}/patch?from=12

# 3. 下载补丁（url 已带签名，支持 Range 断点续传）
GET ${base}/api/patch/{latest.id}?from=12&exp=...&sig=...

# 4. 用本地旧 APK 合并补丁，校验通过后调起安装`}</pre>

          <h3 className="mt-5 text-sm font-semibold">补丁信息响应</h3>
          <pre className="code-block mt-3">{`{
  "available": true,
  "fromVersionCode": 12,
  "targetVersionCode": 15,
  "size": 20145241,
  "sha256": "补丁自身 SHA-256",
  "sourceSha256": "旧安装包 SHA-256",
  "targetSha256": "新安装包 SHA-256",
  "url": "${base}/api/patch/xxx?from=12&exp=1730000000&sig=...",
  "expiresAt": 1730000000
}`}</pre>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[13px]">
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.08] dark:border-white/10">
                  <th className="py-2 pr-4 font-medium">字段</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["available", "boolean", "是否有可用补丁；false 时按 reason 回退全量下载"],
                  ["fromVersionCode", "integer", "补丁的源版本号，与请求的 from 一致"],
                  ["targetVersionCode", "integer", "补丁的目标版本号"],
                  ["size", "integer", "补丁字节数"],
                  ["sha256", "string", "补丁 SHA-256，下载后先校验"],
                  ["sourceSha256", "string", "旧安装包 SHA-256，用于确认本地旧包与服务端一致"],
                  ["targetSha256", "string", "新安装包 SHA-256，合并结果必须与之一致"],
                  ["url", "string", "带签名的补丁下载地址，30 分钟有效"],
                  ["expiresAt", "integer", "签名过期时间（Unix 秒）"],
                  ["reason", "string | null", "不可用原因：NO_SOURCE / SOURCE_FILE_MISSING / TARGET_FILE_MISSING / PATCH_TOO_LARGE"],
                ].map(([field, type, desc]) => (
                  <tr key={field} className="border-b border-black/[0.05] last:border-0 dark:border-white/[0.08]">
                    <td className="py-2.5 pr-4 font-mono text-[12px]">{field}</td>
                    <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{type}</td>
                    <td className="py-2.5">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-5 text-sm font-semibold">补丁格式（ASPT1）</h3>
          <p className="mt-2 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            全部整数为大端序，文件由固定头与记录序列构成：
          </p>
          <pre className="code-block mt-3">{`偏移  长度  内容
0     5     魔数 "ASPT1"
5     8     旧安装包字节数（u64）
13    8     新安装包字节数（u64）
21    -     记录序列，直到文件末尾

记录类型
0x01 COPY    u8 类型 + u64 旧包偏移 + u32 复制长度
0x02 INSERT  u8 类型 + u32 长度 + 明文内容`}</pre>

          <h3 className="mt-5 text-sm font-semibold">Kotlin 合并示例</h3>
          <pre className="code-block mt-3">{`/**
 * 用旧 APK 与补丁还原新 APK：逐条记录边读边写，避免整包进内存
 */
fun applyPatch(oldApk: File, patch: File, outApk: File) {
    val data = patch.readBytes()
    require(data.size >= 21 && String(data, 0, 5, Charsets.US_ASCII) == "ASPT1")
    fun u64(off: Int): Long = java.nio.ByteBuffer.wrap(data, off, 8).long
    fun u32(off: Int): Long = java.nio.ByteBuffer.wrap(data, off, 4).int.toLong() and 0xFFFFFFFFL

    val oldSize = u64(5)
    val newSize = u64(13)
    require(oldApk.length() == oldSize) { "旧安装包与补丁不匹配" }

    java.io.RandomAccessFile(oldApk, "r").use { src ->
        outApk.outputStream().buffered().use { dst ->
            var p = 21
            var written = 0L
            while (p < data.size) {
                when (data[p++].toInt() and 0xFF) {
                    0x01 -> {
                        val offset = u64(p)
                        val length = u32(p + 8).toInt()
                        p += 12
                        src.seek(offset)
                        val buffer = ByteArray(length)
                        src.readFully(buffer)
                        dst.write(buffer)
                        written += length
                    }
                    0x02 -> {
                        val length = u32(p).toInt()
                        p += 4
                        dst.write(data, p, length)
                        p += length
                        written += length
                    }
                    else -> error("未知补丁记录")
                }
            }
            require(written == newSize) { "补丁重建长度不符" }
        }
    }
    // 最后校验 outApk 的 SHA-256 是否等于 targetSha256
}`}</pre>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 只有已发布或已归档的历史版本可以作为补丁源，草稿不作为来源。</li>
            <li>· 补丁签名 30 分钟有效并绑定 from 版本号，切换版本需重新查询。</li>
            <li>· 补丁体积达到新包的 90% 时返回 available=false（PATCH_TOO_LARGE），此时全量下载更划算。</li>
            <li>· 合并前确认本地旧包的 SHA-256 与 sourceSha256 一致，合并后校验目标 SHA-256。</li>
            <li>· 404 / 410 / 416 或任一校验失败都应回退全量下载，不要直接阻断更新。</li>
            <li>· 官方 Flutter 客户端即按此实现：Range 续传下载补丁 + RandomAccessFile 边读边写合并。</li>
          </ul>
        </section>

        <section id="install-report" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">安装上报（可选·单点）</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            已接入 <a href="#sync-api" className="text-brand underline-offset-2 hover:underline">一站式同步</a>
            时无需调用，服务端会按设备版本变化自动推导安装与更新事件；此接口用于只做单次安装上报、不上报整机应用列表的场景。
            下载接口无法判断是首次安装还是更新，也拿不到设备型号，需要这类数据时再单独调用。
          </p>
          <pre className="code-block mt-3">{`POST ${base}/api/analytics/install
Content-Type: application/json

{
  "packageName": "com.example.app",
  "versionCode": 12,
  "installType": "install",
  "deviceId": "aid:9774d56d682e549c",
  "deviceMac": "a4:2b:8c:4e:7a:1b",
  "deviceModel": "Pixel 8",
  "osVersion": "Android 15",
  "channel": "wechat"
}`}</pre>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08]">
                  <th className="py-2 pr-4 font-medium">字段</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 pr-4 font-medium">必填</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["packageName", "string", "是", "应用包名，必须与后台记录一致，否则返回 404"],
                  ["versionCode", "integer", "是", "安装或更新后的版本号，与检查接口返回一致"],
                  ["installType", "string", "是", "install 表示首次安装，update 表示覆盖更新"],
                  ["deviceId", "string", "否", "设备持久标识，推荐 `aid:<ANDROID_ID>`；不传时按 deviceMac 派生，两者都没有则只能按 IP + 型号近似"],
                  ["deviceMac", "string", "否", "设备硬件 MAC，六段十六进制，仅作兜底；随机或占位 MAC 会被服务端忽略"],
                  ["deviceModel", "string", "否", "设备型号，用于后台设备分布，如 Pixel 8"],
                  ["osVersion", "string", "否", "系统版本，用于系统分布，如 Android 15"],
                  ["channel", "string", "否", "分发渠道，与页面地址的 ?from= 对应，如 wechat"],
                ].map(([field, type, required, desc]) => (
                  <tr key={field} className="border-b border-black/[0.04] last:border-0 dark:border-white/[0.06]">
                    <td className="py-2 pr-4 font-mono text-xs">{field}</td>
                    <td className="py-2 pr-4 text-neutral-500 dark:text-neutral-400">{type}</td>
                    <td className="py-2 pr-4">{required}</td>
                    <td className="py-2 text-neutral-500 dark:text-neutral-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 在安装或更新完成后的首次启动调用一次，不必每次启动都上报。</li>
            <li>· installType 判断：安装前查询目标包是否已存在，存在传 update，否则传 install。</li>
            <li>· 成功返回 {`{"ok":true}`}；包名不存在返回 404，参数缺失或非法返回 400。</li>
            <li>· 带设备标识时同一设备同一版本 24 小时内重复上报自动去重；无标识时按 IP + 型号在 5 分钟内去重。</li>
            <li>· 后台「最近活跃设备」按设备唯一键聚合，同型号多台设备用 `ANDROID xxxxxxxx` 或掩码 MAC 区分；一台设备装多个应用不会重复显示。</li>
            <li>· 单 IP 每分钟最多 120 次上报，超出返回 429，响应头 Retry-After 给出建议等待秒数。</li>
            <li>· 不接入时，后台仍统计 PV、下载和渠道来源，只是缺少首次安装/更新与设备分布。</li>
          </ul>
        </section>

        <section id="version-report" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">版本扫描上报（可选·单点）</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            已接入 <a href="#sync-api" className="text-brand underline-offset-2 hover:underline">一站式同步</a>
            时无需调用，同步接口会写入同样的设备版本快照；此接口用于无法批量同步、只想补报版本快照的场景。
            安装上报只记录「安装那一刻」，无法反映老版本是否还有人用，因此需要版本快照来判断存量版本。
          </p>
          <pre className="code-block mt-3">{`POST ${base}/api/analytics/devices
Content-Type: application/json

{
  "deviceId": "aid:9774d56d682e549c",
  "deviceMac": "a4:2b:8c:4e:7a:1b",
  "apps": [
    { "packageName": "com.example.app", "versionCode": 12 },
    { "packageName": "com.example.player", "versionCode": 4 }
  ],
  "deviceModel": "Pixel 8",
  "osVersion": "Android 15",
  "client": "appstore-client"
}`}</pre>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08]">
                  <th className="py-2 pr-4 font-medium">字段</th>
                  <th className="py-2 pr-4 font-medium">类型</th>
                  <th className="py-2 pr-4 font-medium">必填</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["deviceId", "string", "是*", "设备持久标识，推荐 `aid:<ANDROID_ID>`，与安装上报保持一致"],
                  ["deviceMac", "string", "否", "设备硬件 MAC；仅作兜底，提供时服务端仍按 aid > MAC 选键"],
                  ["apps", "array", "是", "已安装应用数组，单次最多 200 条，包名需与后台记录一致"],
                  ["apps[].packageName", "string", "是", "应用包名，未登记的包名会被忽略"],
                  ["apps[].versionCode", "integer", "是", "本机当前安装的版本号，需大于 0"],
                  ["deviceModel", "string", "否", "设备型号，用于设备分布"],
                  ["osVersion", "string", "否", "系统版本，用于系统分布"],
                  ["client", "string", "否", "上报端标识，如 appstore-client"],
                ].map(([field, type, required, desc]) => (
                  <tr key={field} className="border-b border-black/[0.04] last:border-0 dark:border-white/[0.06]">
                    <td className="py-2 pr-4 font-mono text-xs">{field}</td>
                    <td className="py-2 pr-4 text-neutral-500 dark:text-neutral-400">{type}</td>
                    <td className="py-2 pr-4">{required}</td>
                    <td className="py-2 text-neutral-500 dark:text-neutral-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-neutral-400">* deviceId 与 deviceMac 至少提供一项；deviceId 至少 8 字符。</p>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 成功返回 {`{"ok":true,"reported":2,"matched":2}`}，matched 为匹配到仓库应用的条数。</li>
            <li>· 同一设备同一应用只保留一条记录，重复上报仅更新版本号与最近上报时间。</li>
            <li>· deviceId 与 deviceMac 至少提供一项；提供可用 MAC 时服务端会清理该硬件地址下的旧随机 ID 记录，避免同一台设备在版本分布里出现两次。</li>
            <li>· 后台以「最近上报时间」判断活跃：默认看近 30 天，可切换 7 / 90 天窗口。</li>
            <li>· 占比低于 2% 且发布超过 30 天的旧版本会标记「建议淘汰」，删除前请确认无回滚需求。</li>
            <li>· 未接入时版本分布为空，页面会提示需要客户端上报。</li>
          </ul>
        </section>

        <section id="dev-api" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">开发接口与脚本接入</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            下面的接口用于脚本化发布：上传版本、改更新日志与强制更新策略、排序截图。全部位于
            <code className="font-mono text-[12px]">/api/dev</code>
            下，只能操作本人应用。鉴权支持两种方式：浏览器里的登录会话 Cookie，或开发者 API Key（
            <code className="font-mono text-[12px]">Authorization: Bearer ak_xxx</code>）。
            Key 的签发与吊销必须用 Cookie 会话，避免 Key 自我复制；Key 可设为只读（scope=READ），
            只读 Key 仅能调用查询接口，发布、修改与删除会被拒绝。CI 场景建议再加两道收窄：
            用 <code className="font-mono text-[12px]">appId</code> 限定只能操作某个应用，
            用 <code className="font-mono text-[12px]">expiresAt</code> 设置有效期，泄露面更小。
            管理员不需要 Key，直接使用管理后台会话即可。
          </p>

          <pre className="code-block mt-3 text-[11.5px]">{`# 1. 登录并保存 Cookie（脚本首次执行）
curl -c cookie.txt -X POST ${base}/api/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"username":"developer","password":"********"}'

# 2. 用登录会话签发 API Key（明文只返回一次）
curl -b cookie.txt -X POST ${base}/api/dev/api-keys \\
  -H "Content-Type: application/json" \\
  -d '{"name":"CI 发布脚本","scope":"FULL","appId":"<app-id>","expiresAt":"2027-03-01T00:00:00.000Z"}'
# → { "key": "ak_xxx", "apiKey": { "id": "...", "prefix": "ak_xxx", "scope": "FULL", "appId": "...", "expiresAt": "..." } }
# scope 可填 FULL（读写）或 READ（只读查询）
# appId 可省略（全部可访问应用）；expiresAt 可省略（永久有效），建议 CI 至少设 90 天

# 3. 之后所有 /api/dev 接口都可用 Bearer，无需再登录
curl -H "Authorization: Bearer ak_xxx" ${base}/api/dev/apps

# 4. 到期前轮换：旧 Key 立即失效，新 Key 沿用相同范围与应用
curl -b cookie.txt -X POST ${base}/api/dev/api-keys/<key-id>/rotate`}</pre>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· Key 明文仅创建时返回一次，数据库只存 SHA-256；最多同时持有 10 枚，吊销后立即失效。</li>
            <li>· 只读 Key（scope=READ）只能查询应用与版本，上传、发布、删除、改资料等写操作统一返回 403。</li>
            <li>· 应用范围 Key（appId）只能读取与写入该应用：应用列表只返回它，操作其他应用返回 403，创建应用、上传创建用安装包、修改账号资料也会被拒绝。</li>
            <li>· 有效期 Key（expiresAt）到期后立即失效，不会自动续期；轮换接口只在登录会话下可用，新 Key 继承旧 Key 的范围、应用与到期时间。</li>
            <li>· 写接口有同源校验：请求带 <code className="font-mono text-[11px]">Origin</code> 时必须与站点一致；curl / 服务端脚本不带 Origin 会被放行，浏览器跨站调用会被拒绝（403）。</li>
            <li>· <code className="font-mono text-[11px]">type</code> 必须是后台「分区管理」里已存在且启用的分区 key，否则创建应用会报「所选分区不存在或已停用」；<code className="font-mono text-[11px]">category</code> 是分类字段，与 <code className="font-mono text-[11px]">type</code> 相互独立。</li>
          </ul>

          <h3 className="mt-6 text-sm font-semibold">版本上传与元信息</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08]">
                  <th className="py-2 pr-4 font-medium">接口 / 参数</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["POST /api/dev/apps/{id}/releases", "请求体为 APK 二进制流（兼容旧脚本）；大文件建议改用分片上传 + staged 提交"],
                  ["POST /api/dev/apps/{id}/releases/staged", "用分片上传 complete 返回的 token 提交版本，支持图标与更新日志"],
                  ["?publish=0", "只建草稿，缺省上传后直接发布为当前版本"],
                  ["?overwrite=1", "版本号已存在时用本次安装包覆盖，保留版本 ID 与下载次数"],
                  ["?forceUpdate=1", "标记强制更新，客户端不允许跳过"],
                  ["?minSupportedVersionCode=N", "低于 N 的客户端视为必须升级，需 ≤ 本次版本号"],
                  ["GET /api/dev/apps/{id}/releases", "版本列表，含草稿与已归档，字段与下方 PATCH 返回一致"],
                  ["PATCH /api/dev/releases/{id}", "只改 changelog / forceUpdate / minSupportedVersionCode，不动安装包与发布状态"],
                  ["PATCH /api/dev/apps/{id}/screenshots", "重排截图，body 为 { order: [2,0,1] }，必须是完整排列"],
                ].map(([api, desc]) => (
                  <tr key={api} className="border-b border-black/[0.04] last:border-0 dark:border-white/[0.06]">
                    <td className="py-2 pr-4 font-mono text-[11.5px]">{api}</td>
                    <td className="py-2 text-neutral-500 dark:text-neutral-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <pre className="code-block mt-3 text-[11.5px]">{`# 改更新日志 + 强制更新 + 最低支持版本（字段可只传一个）
curl -X PATCH ${base}/api/dev/releases/RELEASE_ID \\
  -H "Authorization: Bearer ak_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"changelog":"修复崩溃","forceUpdate":true,"minSupportedVersionCode":12}'

# 调整截图顺序：把第 3 张移到最前
curl -X PATCH ${base}/api/dev/apps/APP_ID/screenshots \\
  -H "Authorization: Bearer ak_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"order":[2,0,1]}'`}</pre>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 更新日志最长 4000 字；传空字符串表示清空，字段缺省表示保持原值。</li>
            <li>· <code className="font-mono text-[11px]">minSupportedVersionCode</code> 传 null 清除限制，且不能高于该版本自身 versionCode。</li>
            <li>· 截图排序的 order 是「原索引按新顺序排列」，缺项、重复或越界都会返回 400。</li>
            <li>· 管理端同款接口：<code className="font-mono text-[11px]">/api/admin/releases/&#123;id&#125;</code>、<code className="font-mono text-[11px]">/api/admin/apps/&#123;id&#125;/releases</code>、<code className="font-mono text-[11px]">/api/admin/apps/&#123;id&#125;/screenshots</code>，仅接受管理员 Cookie。</li>
          </ul>
        </section>

        <section id="chunked-upload" className="surface scroll-mt-24 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">分片上传（断点续传）</h2>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
              推荐
            </span>
          </div>
          <p className="mt-3 text-sm leading-7 text-neutral-600 dark:text-neutral-300">
            大文件不再一次性整包上传：前端按 5 MB 切片，每片单独校验 SHA-256 后落盘，
            服务端记录已完成分片。网络中断或刷新页面后，重新选择同一个文件只会补传缺失分片，
            已上传部分不会重来。管理后台的上传向导已默认走这套协议；脚本也可按下面的流程接入。
          </p>

          <h3 className="mt-5 text-sm font-semibold">接口流程</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[13px]">
              <thead className="text-xs text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.06] dark:border-white/[0.08]">
                  <th className="py-2 pr-4 font-medium">步骤</th>
                  <th className="py-2 pr-4 font-medium">接口</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {[
                  ["1. 初始化 / 续传", "POST /api/apk-upload", "传 filename、fileSize、chunkSize 与可选 uploadId，返回 uploadId、totalChunks、received"],
                  ["2. 查进度", "GET /api/apk-upload/{id}", "断线后先查 received，只补缺失下标；24 小时内有效"],
                  ["3. 传分片", "PUT /api/apk-upload/{id}/chunks/{index}", "body 为分片二进制，X-Chunk-Sha256 为分片摘要；相同内容幂等"],
                  ["4. 合并解析", "POST /api/apk-upload/{id}/complete", "校验大小与整文件 SHA-256，返回暂存 token 与解析结果"],
                  ["5. 提交版本", "POST /api/{admin|dev}/apps/{id}/releases/staged", "用上一步的 token 发布或存草稿，支持封面与更新日志"],
                  ["放弃上传", "DELETE /api/apk-upload/{id}", "删除会话与已落盘分片"],
                ].map(([step, api, desc]) => (
                  <tr key={step} className="border-b border-black/[0.04] last:border-0 dark:border-white/[0.06]">
                    <td className="py-2 pr-4 whitespace-nowrap">{step}</td>
                    <td className="py-2 pr-4 font-mono text-[11.5px]">{api}</td>
                    <td className="py-2 text-neutral-500 dark:text-neutral-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <pre className="code-block mt-3 text-[11.5px]">{`# 1. 初始化（Cookie 或开发者 Bearer 均可）
curl -b cookie.txt -X POST \${BASE}/api/apk-upload \\
  -H 'Content-Type: application/json' \\
  -d '{"filename":"app.apk","fileSize":51380224,"chunkSize":5242880}'
# → {"uploadId":"…","chunkSize":5242880,"totalChunks":10,"received":[],"uploadedBytes":0}

# 2. 切片并按 received 只补缺失分片
split -b 5242880 -d -a 4 app.apk part-
for f in part-*; do
  i=\$((10#\${f##*-}))
  curl -b cookie.txt -X PUT "\${BASE}/api/apk-upload/\${ID}/chunks/\${i}" \\
    -H "X-Chunk-Sha256: \$(sha256sum "\$f" | cut -d' ' -f1)" \\
    --data-binary @"\$f"
done

# 3. 合并并解析，拿到 token 后走 staged 提交
curl -b cookie.txt -X POST "\${BASE}/api/apk-upload/\${ID}/complete"`}</pre>

          <ul className="mt-4 space-y-1.5 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            <li>· 分片默认 5 MB，可传 1–16 MB；单会话最多 4096 片，24 小时未完成自动清理。</li>
            <li>· 每个分片必须与声明的字节数完全一致，服务端会重算 SHA-256，不符直接 400。</li>
            <li>· 缺少分片时 complete 返回 400，<code className="font-mono text-[11px]">details.missing</code> 给出补传下标；整文件摘要不符也会拒绝合并。</li>
            <li>· 上传会话绑定账号，其他人的 uploadId 无法查询、续传或合并。</li>
            <li>· 浏览器端续传 ID 存在 localStorage，按「文件名 + 大小 + 修改时间」区分；换文件会重新建会话。</li>
          </ul>
        </section>

        <section id="public-apis" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">其他公开接口</h2>
          <div className="mt-3 divide-y divide-black/[0.05] text-[13px] dark:divide-white/[0.08]">
            {[
              ["GET /api/public/apps", "公开应用列表，支持 q、type、category、tag、sort 参数"],
              ["GET /api/public/apps/{slug}", "应用详情，含截图、当前版本与历史版本"],
              ["GET /api/public/apps/{slug}/releases", "应用已发布的版本列表"],
              ["GET /api/public/releases/{id}/download-ticket", "获取带时效签名的下载短链"],
              ["GET /api/public/releases/{id}/patch", "查询增量补丁信息，from 传当前已安装的 versionCode"],
              ["GET /api/patch/{id}", "下载增量补丁，支持 Range 断点续传"],
              ["POST /api/client/sync", "一站式同步（推荐），检查更新 + 版本快照 + 安装事件一次完成"],
              ["POST /api/analytics/install", "安装/更新上报（可选·单点），记录首次安装、设备与渠道"],
              ["POST /api/analytics/devices", "设备版本快照上报（可选），统计旧版本还有多少设备在用"],
              ["POST /api/analytics/pageview", "页面浏览上报，由前台页面自动调用"],
              ["GET /api/health", "健康检查，返回数据库与存储目录状态（正常 200 / 异常 503）"],
              ["GET /api/openapi", "可视化接口文档；加 ?format=json 获取 OpenAPI 3.1 描述"],
            ].map(([path, desc]) => (
              <div key={path} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <code className="font-mono text-[12px] text-neutral-800 dark:text-neutral-200">{path}</code>
                <span className="text-neutral-500 dark:text-neutral-400">{desc}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl bg-black/[0.03] px-4 py-3.5 dark:bg-white/[0.05]">
            <p className="text-[13px] leading-6 text-neutral-600 dark:text-neutral-300">
              健康检查可用于部署探活与监控告警，脚本直接判断 HTTP 状态码即可，无需解析响应体：
            </p>
            <pre className="code-block mt-2.5 text-[11.5px]">{`GET ${base}/api/health

{
  "status": "ok",
  "checks": { "database": true, "storage": true },
  "uptime": 128,
  "timestamp": "2026-11-27T14:10:09.000Z"
}`}</pre>
          </div>
        </section>

        <section id="errors" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">错误码与限流</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.08] dark:border-white/10">
                  <th className="py-2 pr-4 font-medium">错误码</th>
                  <th className="py-2 pr-4 font-medium">HTTP</th>
                  <th className="py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {ERROR_CODES.map((row) => (
                  <tr key={row.code} className="border-b border-black/[0.05] last:border-0 dark:border-white/[0.08]">
                    <td className="py-2.5 pr-4 font-mono text-[12px]">{row.code}</td>
                    <td className="py-2.5 pr-4">{row.status}</td>
                    <td className="py-2.5">{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="mt-6 text-sm font-semibold">频率限制</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr className="border-b border-black/[0.08] dark:border-white/10">
                  <th className="py-2 pr-4 font-medium">接口</th>
                  <th className="py-2 pr-4 font-medium">限制</th>
                  <th className="py-2 font-medium">超出后</th>
                </tr>
              </thead>
              <tbody className="text-neutral-600 dark:text-neutral-300">
                {RATE_LIMITS.map(([path, limit, result]) => (
                  <tr key={path} className="border-b border-black/[0.05] last:border-0 dark:border-white/[0.08]">
                    <td className="py-2.5 pr-4 font-mono text-[12px]">{path}</td>
                    <td className="py-2.5 pr-4">{limit}</td>
                    <td className="py-2.5">{result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[13px] leading-6 text-neutral-500 dark:text-neutral-400">
            限流按 IP 计数，建议客户端在启动时检查一次更新，并在应用回到前台时按需重试；
            收到 429 时优先读取 Retry-After，没有该响应头则等待 1 分钟后再试。
          </p>
        </section>

        <section id="faq" className="surface scroll-mt-24 p-6 sm:p-8">
          <h2 className="text-lg font-semibold">常见问题</h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="font-medium">为什么返回 404？</dt>
              <dd className="mt-1 leading-7 text-neutral-500 dark:text-neutral-400">
                常见原因是包名与上传 APK 不一致，或还没有已发布的正式版本。
              </dd>
            </div>
            <div>
              <dt className="font-medium">可以用 versionName 比较版本吗？</dt>
              <dd className="mt-1 leading-7 text-neutral-500 dark:text-neutral-400">
                不可以。请使用 versionCode，服务端按整数比较，versionName 仅用于展示。
              </dd>
            </div>
            <div>
              <dt className="font-medium">下载地址可以缓存吗？</dt>
              <dd className="mt-1 leading-7 text-neutral-500 dark:text-neutral-400">
                不建议。签名 30 分钟后过期，每次更新流程都应重新获取。
              </dd>
            </div>
            <div>
              <dt className="font-medium">如何成为开发者？</dt>
              <dd className="mt-1 leading-7 text-neutral-500 dark:text-neutral-400">
                开发者账号由管理员在后台创建。拿到账号后使用统一登录入口进入开发者控制台。
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}

/**
 * 文档页骨架。
 * @returns 占位结构
 */
function DocsSkeleton() {
  return (
    <div className="page-shell flex flex-1 animate-pulse gap-10 py-10 lg:grid-cols-[220px_minmax(0,1fr)]">
      <div className="hidden h-64 rounded-[18px] bg-black/[0.04] lg:block" />
      <div className="min-w-0 space-y-4">
        <div className="h-10 w-56 rounded-[11px] bg-black/[0.05]" />
        <div className="h-40 rounded-[18px] bg-black/[0.04]" />
        <div className="h-64 rounded-[18px] bg-black/[0.04]" />
      </div>
    </div>
  );
}

/**
 * 公开接入文档页。
 * @returns 页面内容
 */
export default function DocsPage() {
  return (
    <Suspense fallback={<DocsSkeleton />}>
      <DocsContent />
    </Suspense>
  );
}

/**
 * 内嵌版接入文档：供开发者后台直接展示，不新开标签页。
 * @returns 文档内容
 */
export function DocsEmbedded() {
  return (
    <Suspense fallback={<DocsSkeleton />}>
      <DocsContent embedded />
    </Suspense>
  );
}
