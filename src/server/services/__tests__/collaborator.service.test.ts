import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../db";
import {
  addCollaborator,
  listCollaborators,
  removeCollaborator,
} from "../collaborator.service";
import {
  assertDeveloperApp,
  assertDeveloperAppWrite,
  createDeveloper,
  createDeveloperApp,
  listDeveloperApps,
  setDeveloperStatus,
} from "../developer.service";

/** 创建测试开发者与应用。 */
async function seed() {
  const owner = await createDeveloper({ username: "owner", password: "secret-123" });
  const mate = await createDeveloper({ username: "mate", password: "secret-123" });
  const app = await createDeveloperApp(owner.id, {
    slug: "shared-app",
    name: "共享应用",
    summary: "协作者测试",
    type: "ANDROID",
    category: "工具",
    packageName: "com.demo.shared",
  });
  return { owner, mate, app };
}

describe("应用协作者", () => {
  beforeEach(async () => {
    await prisma.appCollaborator.deleteMany();
    await prisma.release.deleteMany();
    await prisma.app.deleteMany();
    await prisma.developer.deleteMany();
  });

  it("编辑者可以读写，只读协作者不能写", async () => {
    const { owner, mate, app } = await seed();

    const editor = await addCollaborator(app.id, "mate", "EDITOR");
    expect(editor.username).toBe("mate");
    expect(editor.role).toBe("EDITOR");
    await expect(assertDeveloperApp(app.id, mate.id)).resolves.toMatchObject({ id: app.id });
    await expect(assertDeveloperAppWrite(app.id, mate.id)).resolves.toMatchObject({ id: app.id });

    const viewer = await addCollaborator(app.id, mate.id, "VIEWER");
    expect(viewer.role).toBe("VIEWER");
    await expect(assertDeveloperApp(app.id, mate.id)).resolves.toMatchObject({ id: app.id });
    await expect(assertDeveloperAppWrite(app.id, mate.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    expect((await listCollaborators(app.id)).map((item) => item.developerId)).toEqual([mate.id]);
    // 归属者不会被添加为协作者
    await expect(addCollaborator(app.id, owner.id, "EDITOR")).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("被协作应用出现在开发者列表并标记角色，移除后失去访问权", async () => {
    const { mate, app } = await seed();
    await addCollaborator(app.id, mate.id, "EDITOR");

    const apps = await listDeveloperApps(mate.id);
    expect(apps.map((item) => item.id)).toEqual([app.id]);
    expect(apps[0]?.accessRole).toBe("EDITOR");

    await removeCollaborator(app.id, mate.id);
    await expect(assertDeveloperApp(app.id, mate.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await listDeveloperApps(mate.id)).toHaveLength(0);
  });

  it("停用的开发者不能成为协作者", async () => {
    const { mate, app } = await seed();
    await setDeveloperStatus(mate.id, "DISABLED");
    await expect(addCollaborator(app.id, mate.id, "EDITOR")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
