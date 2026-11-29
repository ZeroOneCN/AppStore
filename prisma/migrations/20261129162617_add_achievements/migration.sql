-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'trophy',
    "metric" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DeveloperAchievement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "achievementId" TEXT NOT NULL,
    "developerId" TEXT NOT NULL,
    "unlockedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" DATETIME,
    "progressValue" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    CONSTRAINT "DeveloperAchievement_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeveloperAchievement_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "Developer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SiteSetting" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "siteName" TEXT NOT NULL DEFAULT '应用仓库',
    "maxApkMb" INTEGER NOT NULL DEFAULT 200,
    "baseUrl" TEXT NOT NULL DEFAULT '',
    "registrationMode" TEXT NOT NULL DEFAULT 'OFF',
    "achievementEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_SiteSetting" ("baseUrl", "id", "maxApkMb", "registrationMode", "siteName", "updatedAt") SELECT "baseUrl", "id", "maxApkMb", "registrationMode", "siteName", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Achievement_enabled_sortOrder_idx" ON "Achievement"("enabled", "sortOrder");

-- CreateIndex
CREATE INDEX "DeveloperAchievement_developerId_notifiedAt_idx" ON "DeveloperAchievement"("developerId", "notifiedAt");

-- CreateIndex
CREATE INDEX "DeveloperAchievement_achievementId_idx" ON "DeveloperAchievement"("achievementId");

-- CreateIndex
CREATE UNIQUE INDEX "DeveloperAchievement_achievementId_developerId_key" ON "DeveloperAchievement"("achievementId", "developerId");
