-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AnalyticsEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "appId" TEXT,
    "releaseId" TEXT,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "path" TEXT NOT NULL DEFAULT '',
    "channel" TEXT NOT NULL DEFAULT '',
    "refererHost" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "ipHash" TEXT NOT NULL DEFAULT '',
    "visitorId" TEXT NOT NULL DEFAULT '',
    "userAgent" TEXT NOT NULL DEFAULT '',
    "deviceModel" TEXT NOT NULL DEFAULT '',
    "osVersion" TEXT NOT NULL DEFAULT '',
    "installType" TEXT NOT NULL DEFAULT '',
    "versionCode" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_AnalyticsEvent" ("appId", "channel", "createdAt", "deviceModel", "id", "installType", "ip", "ipHash", "osVersion", "path", "refererHost", "releaseId", "type", "userAgent", "versionCode", "visitorId") SELECT "appId", "channel", "createdAt", "deviceModel", "id", "installType", "ip", "ipHash", "osVersion", "path", "refererHost", "releaseId", "type", "userAgent", "versionCode", "visitorId" FROM "AnalyticsEvent";
-- 历史下载事件按对应版本安装包体积回填流量
UPDATE "new_AnalyticsEvent"
SET "bytes" = COALESCE((SELECT "fileSize" FROM "Release" WHERE "Release"."id" = "new_AnalyticsEvent"."releaseId"), 0)
WHERE "type" = 'download' AND "releaseId" IS NOT NULL;
DROP TABLE "AnalyticsEvent";
ALTER TABLE "new_AnalyticsEvent" RENAME TO "AnalyticsEvent";
CREATE INDEX "AnalyticsEvent_type_createdAt_idx" ON "AnalyticsEvent"("type", "createdAt");
CREATE INDEX "AnalyticsEvent_appId_createdAt_idx" ON "AnalyticsEvent"("appId", "createdAt");
CREATE INDEX "AnalyticsEvent_visitorId_createdAt_idx" ON "AnalyticsEvent"("visitorId", "createdAt");
CREATE INDEX "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
