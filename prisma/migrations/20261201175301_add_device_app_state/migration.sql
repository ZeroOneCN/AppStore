-- CreateTable
CREATE TABLE "DeviceAppState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "appId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "versionCode" INTEGER NOT NULL,
    "client" TEXT NOT NULL DEFAULT '',
    "channel" TEXT NOT NULL DEFAULT '',
    "deviceModel" TEXT NOT NULL DEFAULT '',
    "osVersion" TEXT NOT NULL DEFAULT '',
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "DeviceAppState_appId_versionCode_lastSeenAt_idx" ON "DeviceAppState"("appId", "versionCode", "lastSeenAt");

-- CreateIndex
CREATE INDEX "DeviceAppState_lastSeenAt_idx" ON "DeviceAppState"("lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceAppState_appId_deviceId_key" ON "DeviceAppState"("appId", "deviceId");
