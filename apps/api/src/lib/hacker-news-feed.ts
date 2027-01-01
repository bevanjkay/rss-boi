import type { HackerNewsPage } from "@rss-boi/shared";
import { createHash } from "node:crypto";
import { networkPolicy } from "../config/env.js";
import { prisma } from "../db/client.js";
import { getHackerNewsStories, sanitizeHackerNewsHtml } from "./hacker-news.js";

/** Must match the worker's, or stories would be stored twice. */
function computeGuidHash(guid: string) {
  return createHash("sha256").update(guid).digest("hex");
}

/**
 * Bring a feed's stored stories in line with the page as it is now, so they can
 * be opened and keep their read state. Returns their guid hashes in the page's
 * order, and where the next ones start.
 */
export async function refreshHackerNewsFeed(feedId: string, page: HackerNewsPage, offset: number) {
  const { fetchedAt, items, link, listedGuids, nextOffset, title } = await getHackerNewsStories(page, { offset, policy: networkPolicy });
  const guidHashes = listedGuids.map(computeGuidHash);
  const stories = items.map(item => ({
    author: item.creator ?? null,
    commentsUrl: item.comments,
    contentHtml: item.content
      ? sanitizeHackerNewsHtml(item.content)
      : null,
    feedId,
    guidHash: computeGuidHash(item.guid),
    publishedAt: item.isoDate
      ? new Date(item.isoDate)
      : null,
    title: item.title ?? null,
    url: item.link,
  }));

  // Further down than the feed follows. Kept the way stories that have left the
  // page are: they can be read, but don't count as unread and go in a week.
  if (offset > 0) {
    await prisma.$transaction([
      prisma.entry.createMany({
        data: stories.map(story => ({ ...story, delistedAt: fetchedAt })),
        skipDuplicates: true,
      }),
      prisma.entry.updateMany({
        where: {
          delistedAt: { lt: fetchedAt },
          feedId,
          guidHash: { in: guidHashes },
        },
        data: { delistedAt: fetchedAt },
      }),
    ]);

    return { guidHashes, nextOffset };
  }

  const { lastSuccessAt } = await prisma.feed.findUniqueOrThrow({
    where: { id: feedId },
    select: { lastSuccessAt: true },
  });

  // A shared fetch can be up to a minute old. Don't undo a newer one with it.
  if (lastSuccessAt && lastSuccessAt >= fetchedAt)
    return { guidHashes, nextOffset };

  await prisma.$transaction([
    prisma.entry.createMany({ data: stories, skipDuplicates: true }),
    prisma.entry.updateMany({
      where: {
        delistedAt: { not: null },
        feedId,
        guidHash: { in: guidHashes },
      },
      data: { delistedAt: null },
    }),
    prisma.entry.updateMany({
      where: {
        delistedAt: null,
        feedId,
        guidHash: { notIn: guidHashes },
      },
      data: { delistedAt: fetchedAt },
    }),
    prisma.feed.update({
      where: { id: feedId },
      data: {
        failureCount: 0,
        lastError: null,
        lastFetchedAt: fetchedAt,
        lastSuccessAt: fetchedAt,
        siteUrl: link,
        title,
      },
    }),
  ]);

  return { guidHashes, nextOffset };
}
