import type { Prisma } from "../db/client.js";

// An entry is unread for a user when they have no state row for it, or the
// state row is explicitly unread. Stories that have left their Hacker News page
// no longer count.
export function getUnreadStateFilter(userId: string): Prisma.EntryWhereInput {
  return {
    delistedAt: null,
    OR: [
      {
        entryStates: {
          none: {
            userId,
          },
        },
      },
      {
        entryStates: {
          some: {
            userId,
            isRead: false,
          },
        },
      },
    ],
  };
}
