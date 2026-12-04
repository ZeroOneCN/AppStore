-- 版本发布通道与灰度放量
ALTER TABLE "Release" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'stable';
ALTER TABLE "Release" ADD COLUMN "rolloutPercent" INTEGER NOT NULL DEFAULT 100;
