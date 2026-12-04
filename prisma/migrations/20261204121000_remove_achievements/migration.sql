-- 下线成就系统：删除成就表、解锁记录与站点总开关列

-- DropIndex
DROP INDEX "Achievement_enabled_sortOrder_idx";

-- DropIndex
DROP INDEX "DeveloperAchievement_achievementId_developerId_key";

-- DropIndex
DROP INDEX "DeveloperAchievement_achievementId_idx";

-- DropIndex
DROP INDEX "DeveloperAchievement_developerId_notifiedAt_idx";

-- DropTable（先删子表，再删主表）
PRAGMA foreign_keys=off;
DROP TABLE "DeveloperAchievement";
DROP TABLE "Achievement";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SiteSetting" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "siteName" TEXT NOT NULL DEFAULT '应用仓库',
    "maxApkMb" INTEGER NOT NULL DEFAULT 200,
    "baseUrl" TEXT NOT NULL DEFAULT '',
    "registrationMode" TEXT NOT NULL DEFAULT 'OFF',
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_SiteSetting" ("baseUrl", "id", "maxApkMb", "registrationMode", "siteName", "updatedAt") SELECT "baseUrl", "id", "maxApkMb", "registrationMode", "siteName", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
