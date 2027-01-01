import { prisma } from "../db.js";
import { computeGuidHash } from "./shared.js";

const DELISTED_RETENTION_MS = 7 * 24 * 60 * 60_000;

/**
 * Take entries that have left the page a feed mirrors out of the reader's
 * lists, and delete them once they have been gone a week.
 */
export async function delistMissingEntries(feedId: string, listedGuids: string[]): Promise<number> {
  const now = new Date();
  const guidHashes = listedGuids.map(guid => computeGuidHash(guid));
  const missing = {
    feedId,
    guidHash: { notIn: guidHashes },
  };

  await prisma.entry.updateMany({
    where: {
      delistedAt: { not: null },
      feedId,
      guidHash: { in: guidHashes },
    },
    data: { delistedAt: null },
  });

  await prisma.entry.updateMany({
    where: {
      ...missing,
      delistedAt: null,
    },
    data: { delistedAt: now },
  });

  const { count } = await prisma.entry.deleteMany({
    where: {
      ...missing,
      delistedAt: {
        lt: new Date(now.getTime() - DELISTED_RETENTION_MS),
      },
    },
  });

  return count;
}
