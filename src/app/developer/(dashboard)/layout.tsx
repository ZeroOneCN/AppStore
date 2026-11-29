import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConsoleShell } from "@/components/console/console-shell";
import type { ConsoleNavItem } from "@/components/console/console-nav";
import { AchievementUnlockedPopup } from "@/components/developer/achievement-unlocked-popup";
import { DeveloperAnnouncements } from "@/components/developer/developer-announcements";
import type { DeveloperAnnouncementItem } from "@/lib/announcements";
import type { PendingAchievementItem } from "@/lib/achievements";
import { requireDeveloper } from "@/server/http/session";
import { syncAchievements } from "@/server/services/achievement.service";
import { listAnnouncementsForDeveloper } from "@/server/services/announcement.service";

/** 开发者导航配置 */
const NAV_ITEMS: ConsoleNavItem[] = [
  {
    href: "/developer/apps",
    label: "我的应用",
    group: "应用",
    icon: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  },
  {
    href: "/developer/apps/new",
    label: "新建应用",
    group: "应用",
    icon: "M4 5h16v14H4V5Zm8 3v8m-4-4h8",
  },
  {
    href: "/developer/analytics",
    label: "数据统计",
    group: "运营",
    icon: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  },
  {
    href: "/developer/achievements",
    label: "我的成就",
    group: "运营",
    icon: "M8 4h8v5a4 4 0 0 1-8 0V4Zm-3 1H3v2a3 3 0 0 0 3 3m15-5h-2v2a3 3 0 0 1-3 3M12 13v5m-4 3h8",
  },
  {
    href: "/developer/logs",
    label: "操作日志",
    group: "运营",
    icon: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  },
  {
    href: "/developer/changelog",
    label: "更新日志",
    group: "资源",
    icon: "M6 3h12a2 2 0 0 1 2 2v16l-3-2-3 2-3-2-3 2V5a2 2 0 0 1 2-2Zm3 5h6M9 12h6",
  },
  {
    href: "/developer/docs",
    label: "接入文档",
    group: "资源",
    icon: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm4 4h7M9 12h7",
  },
  {
    href: "/developer/settings",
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
  let developerId = "";
  try {
    const session = await requireDeveloper();
    username = session.username;
    developerId = session.sub;
  } catch {
    redirect("/login?next=%2Fdeveloper%2Fapps");
  }

  // 公告加载失败不影响后台正常使用
  const announcements: DeveloperAnnouncementItem[] = await listAnnouncementsForDeveloper(
    developerId,
  ).catch(() => []);
  // 成就判定失败同样不影响后台使用，下次访问会重新尝试
  const pendingAchievements: PendingAchievementItem[] = await syncAchievements(developerId).catch(
    () => [],
  );

  return (
    <ConsoleShell
      consoleName="开发者门户"
      items={NAV_ITEMS}
      username={username}
      roleLabel="开发者"
    >
      <DeveloperAnnouncements items={announcements} />
      <AchievementUnlockedPopup items={pendingAchievements} />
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
