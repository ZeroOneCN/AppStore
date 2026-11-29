-- AlterTable
ALTER TABLE "AppSection" ADD COLUMN "artifact" TEXT NOT NULL DEFAULT 'APK';

-- 网页作品没有安装包
UPDATE "AppSection" SET "artifact" = 'NONE' WHERE "mode" = 'WEB';
