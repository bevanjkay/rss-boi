import type { CommentDto, EntryCommentsDto, HackerNewsPage, HackerNewsStories } from "@rss-boi/shared";
import type { NetworkPolicy } from "./ssrf.js";
import { getHackerNewsHtml, getHackerNewsListUrl, getHackerNewsStoriesUrl, parseHackerNewsStories } from "@rss-boi/shared";
import sanitizeHtml from "sanitize-html";
import { HttpError } from "./errors.js";
import { readBytesWithLimit, safeFetch } from "./ssrf.js";

const TIMEOUT_MS = 15_000;
// Someone is waiting for the list, and the saved one can stand in for it.
const LIST_TIMEOUT_MS = 5_000;
const LIST_LIFETIME_MS = 60_000;
const MAX_DISCUSSION_BYTES = 10_000_000;

interface DiscussionItem {
  author: string | null;
  children: DiscussionItem[];
  created_at: string;
  id: number;
  text: string | null;
}

/** Keep only the formatting Hacker News offers the people writing on it. */
export function sanitizeHackerNewsHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedAttributes: {
      a: ["href"],
    },
    allowedTags: [
      "a",
      "code",
      "i",
      "p",
      "pre",
    ],
  });
}

async function fetchJson<T>(url: string, policy: NetworkPolicy, signal = AbortSignal.timeout(TIMEOUT_MS)): Promise<T | null> {
  const response = await safeFetch(url, { signal }, { policy });

  if (!response.ok) {
    await response.body?.cancel();

    if (response.status === 404)
      return null;

    throw new Error(`Unexpected response ${response.status}`);
  }

  return JSON.parse((await readBytesWithLimit(response, MAX_DISCUSSION_BYTES)).toString("utf8")) as T;
}

export function parseHackerNewsComments(story: { children: unknown[] }, rankedIds: number[]): EntryCommentsDto {
  let count = 0;

  const toComments = (items: DiscussionItem[]): CommentDto[] => items.flatMap((item) => {
    const replies = toComments(item.children);

    if (item.text)
      count += 1;
    else if (!replies.length)
      return [];

    return [
      {
        author: item.author,
        html: item.text
          ? sanitizeHackerNewsHtml(getHackerNewsHtml(item.text))
          : null,
        id: item.id,
        publishedAt: item.created_at,
        replies,
      },
    ];
  });

  const rankById = new Map(rankedIds.map((id, index) => [id, index]));
  const getRank = ({ id }: CommentDto) => rankById.get(id) ?? rankedIds.length;
  const comments = toComments(story.children as DiscussionItem[])
    .sort((left, right) => getRank(left) - getRank(right));

  return { comments, count };
}

/**
 * A story's whole discussion. Algolia has every reply in one response but
 * lists threads oldest first; the official API knows the order Hacker News
 * shows them in.
 */
export async function fetchHackerNewsComments(itemId: number, { policy }: { policy: NetworkPolicy }): Promise<EntryCommentsDto> {
  try {
    const [story, ranking] = await Promise.all([
      fetchJson<{ children: unknown[] }>(`https://hn.algolia.com/api/v1/items/${itemId}`, policy),
      fetchJson<{ kids?: number[] }>(`https://hacker-news.firebaseio.com/v0/item/${itemId}.json`, policy).catch(() => null),
    ]);

    return parseHackerNewsComments(story ?? { children: [] }, ranking?.kids ?? []);
  }
  catch {
    throw new HttpError(422, "Hacker News didn't answer. Try again in a moment.");
  }
}

async function fetchStories(page: HackerNewsPage, policy: NetworkPolicy) {
  const signal = AbortSignal.timeout(LIST_TIMEOUT_MS);
  const listedIds = await fetchJson<number[]>(getHackerNewsListUrl(page), policy, signal) ?? [];
  const stories = await fetchJson<HackerNewsStories>(getHackerNewsStoriesUrl(page, listedIds), policy, signal);

  if (!stories?.hits.length)
    throw new Error("Hacker News listed no stories");

  return {
    ...parseHackerNewsStories({ ...stories, listedIds }, page),
    fetchedAt: new Date(),
  };
}

const recentStories = new Map<HackerNewsPage, { expiresAt: number; stories: ReturnType<typeof fetchStories> }>();

/** The stories on a page right now, in its order. Everyone who opens it within a minute shares one fetch. */
export function getHackerNewsStories(page: HackerNewsPage, { policy }: { policy: NetworkPolicy }): ReturnType<typeof fetchStories> {
  const recent = recentStories.get(page);

  if (recent && recent.expiresAt > Date.now())
    return recent.stories;

  const stories = fetchStories(page, policy);
  recentStories.set(page, { expiresAt: Date.now() + LIST_LIFETIME_MS, stories });
  stories.catch(() => recentStories.delete(page));
  return stories;
}
