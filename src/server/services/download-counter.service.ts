import { prisma } from "@/server/db";
import { logger } from "@/server/infra/logger";
import { syncAchievementsForApp } from "@/server/services/achievement.service";

/**
 * 下载计数自增：应用与版本下载次数各加一，随后刷新该应用的成就。
 *
 * 全量与增量补丁下载共用此口径：一次下载（从 0 字节开始）计一次，
 * 断点续传不重复计数。计数失败只记录日志，不影响下载本身。
 *
 * @param appId 应用 ID
 * @param releaseId 版本 ID
 * @returns 无
 */
export function incrementDownloadCounters(appId: string, releaseId: string): void {
  void Promise.all([
    // 使用原生 SQL 自增，避免 Prisma 自动刷新 App.updatedAt 导致「更新时间」跟着下载变动
    prisma.$executeRaw`UPDATE "App" SET "downloadCount" = "downloadCount" + 1 WHERE "id" = ${appId}`,
    prisma.release.update({ where: { id: releaseId }, data: { downloadCount: { increment: 1 } } }),
  ])
    // 计数写回后再判定成就，确保新下载量参与阈值比较
    .then(() => syncAchievementsForApp(appId))
    .catch((error: unknown) => {
      logger.warn("下载计数更新失败", {
        appId,
        releaseId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}
