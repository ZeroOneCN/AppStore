import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConsoleShell } from "@/components/console/console-shell";
import type { ConsoleNavItem } from "@/components/console/console-nav";
import { DeveloperAnnouncements } from "@/components/developer/developer-announcements";
import { requireDeveloper } from "@/server/http/session";

/**
 * 开发者导航配置（v8 目标 IA，共 7 项）。
 * 新建应用收进我的应用页头；更新日志并入操作日志页签。
 */
const NAV_ITEMS: ConsoleNavItem[] = [
  {
    href: "/developer",
    label: "工作概览",
    group: "工作台",
    icon: "M3 12 12 3l9 9M5 10v10h5v-6h4v6h5V10",
  },
  {
    href: "/developer/apps",
    label: "我的应用",
    group: "应用",
    icon: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  },
  {
    href: "/developer/analytics",
    label: "数据统计",
    group: "数据",
    icon: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  },
  {
    href: "/developer/docs",
    label: "接入文档",
    group: "资源",
    icon: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm4 4h7M9 12h7",
  },
  {
    href: "/developer/logs",
    label: "操作日志",
    group: "资源",
    icon: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  },
  {
    href: "/developer/account",
    label: "账号设置",
    group: "资源",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0",
  },
];

/**
 * 开发者门户外壳：校验开发者会话并渲染统一控制台布局。
 * @param props.children 页面内容
 * @returns 门户布局
 */
async function DeveloperShell({ children }: { children: React.ReactNode }) {
  await connection();

  let username = "";
  try {
    const session = await requireDeveloper();
    username = session.username;
  } catch {
    redirect("/login?next=%2Fdeveloper");
  }

  return (
    <ConsoleShell
      consoleName="开发者门户"
      items={NAV_ITEMS}
      username={username}
      roleLabel="开发者"
    >
      <DeveloperAnnouncements />
      {children}
    </ConsoleShell>
  );
}

/**
 * 开发者门户布局，会话校验期间展示占位。
 * @param props.children 页面内容
 * @returns 布局结构
 */
export default function DeveloperLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center text-sm text-neutral-500 dark:text-neutral-400">
          正在校验登录状态…
        </div>
      }
    >
      <DeveloperShell>{children}</DeveloperShell>
    </Suspense>
  );
}
