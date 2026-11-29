import type {
  AdminAnnouncementItem,
  AnnouncementReadDetail,
  AnnouncementStyle,
  DeveloperAnnouncementItem,
} from "@/lib/announcements";
import { prisma } from "@/server/db";
import { AppError } from "@/server/infra/errors";

/**
 * 管理员公告列表，附带有效开发者的已读数量。
 * @returns 公告条目与开发者总数
 */
export async function listAnnouncementsForAdmin(): Promise<{
  items: AdminAnnouncementItem[];
  totalDevelopers: number;
}> {
  const [announcements, totalDevelopers] = await Promise.all([
    prisma.announcement.findMany({
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
      include: {
        reads: {
          where: { developer: { status: "ACTIVE" } },
          select: { id: true },
        },
      },
    }),
    prisma.developer.count({ where: { status: "ACTIVE" } }),
  ]);

  return {
    totalDevelopers,
    items: announcements.map((item) => ({
      id: item.id,
      title: item.title,
      content: item.content,
      style: item.style,
      active: item.active,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
      readCount: item.reads.length,
    })),
  };
}

/**
 * 创建公告。
 * @param input 标题、内容、样式与启用状态
 * @returns 新建的公告
 */
export async function createAnnouncement(input: {
  title: string;
  content: string;
  style: AnnouncementStyle;
  active: boolean;
}): Promise<AdminAnnouncementItem> {
  const item = await prisma.announcement.create({
    data: {
      title: input.title,
      content: input.content,
      style: input.style,
      active: input.active,
    },
  });
  return {
    id: item.id,
    title: item.title,
    content: item.content,
    style: item.style,
    active: item.active,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    readCount: 0,
  };
}

/**
 * 更新公告。
 * @param id 公告 ID
 * @param input 需要更新的字段
 * @returns 更新后的公告
 * @throws AppError 公告不存在时抛出 NOT_FOUND
 */
export async function updateAnnouncement(
  id: string,
  input: {
    title?: string;
    content?: string;
    style?: AnnouncementStyle;
    active?: boolean;
  },
): Promise<AdminAnnouncementItem> {
  const exists = await prisma.announcement.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw new AppError("NOT_FOUND", "公告不存在");

  const item = await prisma.announcement.update({ where: { id }, data: input });
  const readCount = await prisma.announcementRead.count({
    where: { announcementId: id, developer: { status: "ACTIVE" } },
  });

  return {
    id: item.id,
    title: item.title,
    content: item.content,
    style: item.style,
    active: item.active,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    readCount,
  };
}

/**
 * 删除公告及其已读记录。
 * @param id 公告 ID
 * @returns 无
 */
export async function deleteAnnouncement(id: string): Promise<void> {
  await prisma.announcement.deleteMany({ where: { id } });
}

/**
 * 开发者可见的公告列表。
 * @param developerId 开发者 ID
 * @returns 启用中的公告与当前开发者已读时间
 */
export async function listAnnouncementsForDeveloper(
  developerId: string,
): Promise<DeveloperAnnouncementItem[]> {
  const items = await prisma.announcement.findMany({
    where: { active: true },
    orderBy: { createdAt: "desc" },
    include: {
      reads: {
        where: { developerId },
        select: { readAt: true },
        take: 1,
      },
    },
  });

  return items.map((item) => ({
    id: item.id,
    title: item.title,
    content: item.content,
    style: item.style,
    createdAt: item.createdAt.toISOString(),
    readAt: item.reads[0]?.readAt.toISOString() ?? null,
  }));
}

/**
 * 标记公告已读，重复调用保持首次已读时间。
 * @param announcementId 公告 ID
 * @param developerId 开发者 ID
 * @returns 已读时间
 * @throws AppError 公告不存在时抛出 NOT_FOUND
 */
export async function markAnnouncementRead(
  announcementId: string,
  developerId: string,
): Promise<{ readAt: string }> {
  const exists = await prisma.announcement.findUnique({
    where: { id: announcementId },
    select: { id: true },
  });
  if (!exists) throw new AppError("NOT_FOUND", "公告不存在");

  const read = await prisma.announcementRead.upsert({
    where: { announcementId_developerId: { announcementId, developerId } },
    create: { announcementId, developerId },
    update: {},
  });
  return { readAt: read.readAt.toISOString() };
}

/**
 * 公告已读明细：所有有效开发者的已读/未读状态。
 * @param announcementId 公告 ID
 * @returns 已读统计与开发者列表
 * @throws AppError 公告不存在时抛出 NOT_FOUND
 */
export async function getAnnouncementReadDetail(
  announcementId: string,
): Promise<AnnouncementReadDetail> {
  const announcement = await prisma.announcement.findUnique({
    where: { id: announcementId },
    select: { id: true, title: true },
  });
  if (!announcement) throw new AppError("NOT_FOUND", "公告不存在");

  const [developers, reads] = await Promise.all([
    prisma.developer.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, username: true, displayName: true },
      orderBy: { username: "asc" },
    }),
    prisma.announcementRead.findMany({
      where: { announcementId, developer: { status: "ACTIVE" } },
      select: { developerId: true, readAt: true },
    }),
  ]);

  const readMap = new Map(reads.map((item) => [item.developerId, item.readAt.toISOString()]));
  const readCount = developers.filter((developer) => readMap.has(developer.id)).length;

  return {
    id: announcement.id,
    title: announcement.title,
    total: developers.length,
    readCount,
    unreadCount: developers.length - readCount,
    developers: developers.map((developer) => ({
      ...developer,
      readAt: readMap.get(developer.id) ?? null,
    })),
  };
}
