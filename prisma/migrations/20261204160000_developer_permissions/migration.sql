-- 开发者能力额度：应用数量上限与私有应用开关
ALTER TABLE "Developer" ADD COLUMN "maxApps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Developer" ADD COLUMN "allowPrivateApps" BOOLEAN NOT NULL DEFAULT 1;
