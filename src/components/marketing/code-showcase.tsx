"use client";

import { useRef, useState, type ReactNode } from "react";

/** 可用语言页签 */
const LANGS = [
  { key: "curl", label: "cURL" },
  { key: "kotlin", label: "Kotlin" },
  { key: "flutter", label: "Flutter" },
] as const;

type LangKey = (typeof LANGS)[number]["key"];

/** 三段接入示例：复制与展示共用同一份纯文本 */
const SAMPLES: Record<LangKey, string> = {
  curl: `# 更新检查：版本、签名地址与最低支持版本
curl "https://apps.01iot.top/api/update/check\\
  ?packageName=com.example.app&versionCode=12"

# 响应
{
  "hasUpdate": true,
  "versionName": "1.7.0",
  "versionCode": 17,
  "force": false,
  "minSupported": 9,
  "size": 18874368,
  "sha256": "9f2c…a41d",
  "downloadUrl": "https://…"
}`,
  kotlin: `// Android：启动时检查一次
val url = "https://apps.01iot.top/api/update/check" +
  "?packageName=$packageName&versionCode=$versionCode"

val json = OkHttpClient().newCall(
  Request.Builder().url(url).build()
).execute().body?.string()

// 解析结果，按需下载
val update = parseUpdate(json)
if (update.hasUpdate) {
  startDownload(
    url = update.downloadUrl,
    sha256 = update.sha256
  )
}`,
  flutter: `// Flutter：优先走一站式同步
final res = await http.post(
  Uri.parse('https://apps.01iot.top/api/client/sync'),
  headers: {'Content-Type': 'application/json'},
  body: jsonEncode({
    'deviceId': deviceId,
    'installed': installedApps,
  }),
);

final data = jsonDecode(res.body);
final updates = (data['updates'] as List)
    .map((e) => Update.fromJson(e))
    .toList();

for (final u in updates) {
  await download(u.downloadUrl);
}`,
};

/** 正在匹配的代码片段：注释、字符串、数字 */
const TOKEN_PATTERN = /(\/\/[^\n]*|#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b-?\d+(?:\.\d+)?\b)/g;

/**
 * 将代码按注释 / 字符串 / 数字着色；字符串后紧跟冒号时按 JSON 键名处理。
 * @param code 原始代码文本
 * @returns 带颜色的节点数组
 */
function highlight(code: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;

  TOKEN_PATTERN.lastIndex = 0;
  while ((match = TOKEN_PATTERN.exec(code)) !== null) {
    if (match.index > lastIndex) nodes.push(code.slice(lastIndex, match.index));

    if (match[1]) {
      nodes.push(
        <span className="c" key={`c-${cursor++}`}>
          {match[1]}
        </span>,
      );
    } else if (match[2]) {
      const isKey = /^\s*:/.test(code.slice(TOKEN_PATTERN.lastIndex));
      nodes.push(
        <span className={isKey ? "k" : "s"} key={`s-${cursor++}`}>
          {match[2]}
        </span>,
      );
    } else {
      nodes.push(
        <span className="n" key={`n-${cursor++}`}>
          {match[3]}
        </span>,
      );
    }

    lastIndex = TOKEN_PATTERN.lastIndex;
  }

  if (lastIndex < code.length) nodes.push(code.slice(lastIndex));
  return nodes;
}

/**
 * 接入代码窗：cURL / Kotlin / Flutter 三个页签与复制按钮。
 * @returns 代码展示区
 */
export function CodeShowcase() {
  const [lang, setLang] = useState<LangKey>("curl");
  const [copied, setCopied] = useState(false);
  const fallbackRef = useRef<HTMLTextAreaElement | null>(null);

  /**
   * 复制当前页签的示例代码，剪贴板不可用时回退到隐藏 textarea。
   * @returns 无
   */
  async function copy(): Promise<void> {
    const text = SAMPLES[lang];
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      const textarea = fallbackRef.current;
      if (!textarea) return;
      textarea.value = text;
      textarea.select();
      document.execCommand("copy");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <div className="mk-code">
      <div className="mk-code__bar" role="tablist" aria-label="接入示例语言">
        {LANGS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={lang === item.key}
            onClick={() => setLang(item.key)}
          >
            {item.label}
          </button>
        ))}
        <button className="mk-code__copy" type="button" onClick={() => void copy()}>
          {copied ? "已复制" : "复制"}
        </button>
      </div>

      {LANGS.map((item) => (
        <pre
          key={item.key}
          role="tabpanel"
          hidden={lang !== item.key}
          aria-label={`${item.label} 接入示例`}
        >
          <code>{highlight(SAMPLES[item.key])}</code>
        </pre>
      ))}

      <div className="mk-code__foot">
        <span>下载地址默认 30 分钟有效</span>
        <a href="/docs">完整字段说明 →</a>
      </div>

      <textarea ref={fallbackRef} readOnly className="sr-only" aria-hidden tabIndex={-1} />
    </div>
  );
}
