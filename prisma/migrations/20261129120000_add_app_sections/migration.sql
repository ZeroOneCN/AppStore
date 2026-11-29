-- CreateTable
CREATE TABLE "AppSection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'RELEASE',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "AppSection_key_key" ON "AppSection"("key");

-- CreateIndex
CREATE INDEX "AppSection_enabled_sortOrder_idx" ON "AppSection"("enabled", "sortOrder");

-- 初始化默认分区：原有应用数据分别归属 Android 与网页作品
INSERT INTO "AppSection" ("id", "key", "name", "mode", "enabled", "sortOrder", "createdAt", "updatedAt")
VALUES
    ('sec_android', 'ANDROID', 'Android', 'RELEASE', true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('sec_web', 'WEB', '网页作品', 'WEB', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
