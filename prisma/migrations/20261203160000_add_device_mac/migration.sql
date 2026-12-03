-- AlterTable
ALTER TABLE "AnalyticsEvent" ADD COLUMN "deviceMac" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "DeviceAppState" ADD COLUMN "deviceMac" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "AnalyticsEvent_deviceMac_createdAt_idx" ON "AnalyticsEvent"("deviceMac", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceAppState_deviceMac_lastSeenAt_idx" ON "DeviceAppState"("deviceMac", "lastSeenAt");
