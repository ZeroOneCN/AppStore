import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConsoleShell } from "@/components/console/console-shell";
import type { ConsoleNavItem } from "@/components/console/console-nav";
import { requireAdmin } from "@/server/http/session";

/**
 * 管理员导航配置（v8 目标 IA，共 10 项）。
 * 一个域一个入口：新建应用收进应用管理页头，统计与日志用页签承载。
 */
const NAV_ITEMS: ConsoleNavItem[] = [
  {
    href: "/admin",
    label: "工作概览",
    group: "工作台",
    icon: "M3 12 12 3l9 9M5 10v10h5v-6h4v6h5V10",
  },
  {
    href: "/admin/apps",
    label: "应用管理",
    group: "应用",
    icon: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  },
  {
    href: "/admin/sections",
    label: "分区管理",
    group: "应用",
    icon: "M4 5h7v14H4V5Zm9 0h7v14h-7V5Zm-9 5h7M13 14h7",
  },
  {
    href: "/admin/accounts",
    label: "账号管理",
    group: "账号",
    icon: "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6m3-3h-6",
  },
  {
    href: "/admin/data",
    label: "数据中心",
    group: "数据",
    icon: "M5 20V10m5 10V4m5 16v-7m5 7V8",
  },
  {
    href: "/admin/recommendations",
    label: "推荐管理",
    group: "运营",
    icon: "M4 6h16M4 12h16M4 18h10",
  },
  {
    href: "/admin/announcements",
    label: "公告管理",
    group: "运营",
    icon: "M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  },
  {
    href: "/admin/achievements",
    label: "成就管理",
    group: "运营",
    icon: "M8 4h8v5a4 4 0 0 1-8 0V4Zm-3 1H3v2a3 3 0 0 0 3 3m15-5h-2v2a3 3 0 0 1-3 3M12 13v5m-4 3h8",
  },
  {
    href: "/admin/docs",
    label: "接入文档",
    group: "资源",
    icon: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm4 4h7M9 12h7",
  },
  {
    href: "/admin/logs",
    label: "日志中心",
    group: "系统",
    icon: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  },
  {
    href: "/admin/settings",
    label: "系统设置",
    group: "系统",
    icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2",
  },
];

/**
 * 后台外壳：校验管理员会话并渲染统一控制台布局。
 * @param props.children 页面内容
 * @returns 后台布局
 */
async function AdminShell({ children }: { children: React.ReactNode }) {
  await connection();

  let username = "";
  try {
    username = (await requireAdmin()).username;
  } catch {
    redirect("/login?next=%2Fadmin");
  }

  return (
    <ConsoleShell
      consoleName="管理后台"
      items={NAV_ITEMS}
      username={username}
      roleLabel="管理员"
    >
      {children}
    </ConsoleShell>
  );
}

/**
 * 后台布局，会话校验期间展示占位。
 * @param props.children 页面内容
 * @returns 布局结构
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center text-sm text-neutral-500 dark:text-neutral-400">
          正在校验登录状态…
        </div>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
