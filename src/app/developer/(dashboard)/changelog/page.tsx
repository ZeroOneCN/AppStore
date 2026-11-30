import { connection } from "next/server";
import { Suspense } from "react";
import { ChangelogView } from "@/components/changelog-view";
import { requireDeveloperPage } from "@/server/http/guards";

/**
 * 开发者更新日志数据区。
 * @returns 更新日志页面
 */
async function DeveloperChangelogContent() {
  await connection();
  await requireDeveloperPage("/developer/changelog");

  return <ChangelogView />;
}

/**
 * 开发者后台更新日志页。
 * @returns 页面内容
 */
export default function DeveloperChangelogPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full animate-pulse space-y-4">
          <div className="h-10 w-40 rounded-xl bg-parchment" />
          <div className="h-16 rounded-[18px] bg-parchment" />
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 rounded-[18px] bg-parchment" />
          ))}
        </div>
      }
    >
      <DeveloperChangelogContent />
    </Suspense>
  );
}
