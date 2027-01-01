export type HackerNewsPage = "news" | "newest" | "show";

const HACKER_NEWS_HOST = "news.ycombinator.com";

// New moves through about 30 stories an hour, so one page of it would leave
// gaps between checks.
const PAGES: Record<HackerNewsPage, { list: string; storyCount: number; title: string }> = {
  news: { list: "topstories", storyCount: 30, title: "Hacker News" },
  newest: { list: "newstories", storyCount: 100, title: "Hacker News: New" },
  show: { list: "showstories", storyCount: 30, title: "Hacker News: Show HN" },
};

const PAGE_BY_PATH = new Map<string, HackerNewsPage>([
  ["", "news"],
  ["news", "news"],
  ["newest", "newest"],
  ["show", "show"],
]);

function parseHackerNewsUrl(address: string) {
  if (!URL.canParse(address))
    return null;

  const url = new URL(address);
  return url.hostname === HACKER_NEWS_HOST
    ? {
        path: url.pathname.replace(/^\/|\/$/g, ""),
        searchParams: url.searchParams,
      }
    : null;
}

/** Which Hacker News page an address is, when it's one that can be followed as a feed. */
export function getHackerNewsPage(address: string): HackerNewsPage | null {
  const url = parseHackerNewsUrl(address);
  return url
    ? PAGE_BY_PATH.get(url.path) ?? null
    : null;
}

export function getHackerNewsPageUrl(page: HackerNewsPage): string {
  return `https://${HACKER_NEWS_HOST}/${page}`;
}

export function getHackerNewsPageTitle(page: HackerNewsPage): string {
  return PAGES[page].title;
}

/** The id in a Hacker News discussion address, or null when the address is anything else. */
export function getHackerNewsItemId(address: string): number | null {
  const url = parseHackerNewsUrl(address);
  const id = url?.path === "item"
    ? url.searchParams.get("id") ?? ""
    : "";

  return /^\d{1,15}$/.test(id)
    ? Number(id)
    : null;
}

export function getHackerNewsItemUrl(id: number | string): string {
  return `https://${HACKER_NEWS_HOST}/item?id=${id}`;
}

/** Hacker News puts `<p>` between paragraphs, which leaves the first one without any. */
export function getHackerNewsHtml(text: string): string {
  return /^<(?:p|pre)\b/i.test(text)
    ? text
    : `<p>${text}`;
}

/** The official API's list of the story ids on a page, in the page's order. */
export function getHackerNewsListUrl(page: HackerNewsPage): string {
  return `https://hacker-news.firebaseio.com/v0/${PAGES[page].list}.json`;
}

/**
 * The details of the stories on a page. The official API needs a request for
 * each one, while Algolia's search API returns them all at once. Comments carry
 * their story's tag too, so they have to be ruled out.
 */
export function getHackerNewsStoriesUrl(page: HackerNewsPage, listedIds: number[]): string {
  const { storyCount } = PAGES[page];
  const url = new URL("https://hn.algolia.com/api/v1/search");
  url.searchParams.set("tags", `story,(${listedIds.slice(0, storyCount).map(id => `story_${id}`).join(",")})`);
  url.searchParams.set("hitsPerPage", String(storyCount));
  return url.toString();
}

export interface HackerNewsStories {
  hits: {
    author?: string;
    created_at?: string;
    objectID: string;
    story_text?: string | null;
    title?: string;
    url?: string | null;
  }[];
}

function getWebsite(address: string | null | undefined): URL | null {
  if (!address || !URL.canParse(address))
    return null;

  const url = new URL(address);
  return ["http:", "https:"].includes(url.protocol)
    ? url
    : null;
}

/** A page's stories as feed items, in the page's order rather than Algolia's. */
export function parseHackerNewsStories({ hits, listedIds }: HackerNewsStories & { listedIds: number[] }, page: HackerNewsPage) {
  const rankById = new Map(listedIds.map((id, index) => [
    String(id),
    index,
  ]));
  const getRank = ({ objectID }: { objectID: string }) => rankById.get(objectID) ?? listedIds.length;

  return {
    items: [...hits].sort((left, right) => getRank(left) - getRank(right)).map((story) => {
      const discussionUrl = getHackerNewsItemUrl(story.objectID);
      const website = getWebsite(story.url);
      const content = [
        website
          ? `<p>Links to <a href="${website.href.replaceAll("&", "&amp;")}">${website.hostname.replace(/^www\./, "")}</a></p>`
          : "",
        story.story_text
          ? getHackerNewsHtml(story.story_text)
          : "",
      ].join("");

      return {
        comments: discussionUrl,
        content: content || undefined,
        creator: story.author,
        guid: discussionUrl,
        isoDate: story.created_at,
        link: website?.href ?? discussionUrl,
        title: story.title,
      };
    }),
    link: getHackerNewsPageUrl(page),
    // Includes any story whose details Algolia left out.
    listedGuids: listedIds.slice(0, PAGES[page].storyCount).map(getHackerNewsItemUrl),
    title: getHackerNewsPageTitle(page),
  };
}
