import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { parseHackerNewsStories } from "@rss-boi/shared";
import { fetchHackerNewsStories } from "../src/poller/hacker-news.js";
import { parseFeed } from "../src/poller/parse-feed.js";
import { createNetworkPolicy } from "../src/poller/ssrf.js";

const policy = createNetworkPolicy({ allowPrivate: true });
const LINK_STORY = {
  author: "ada",
  created_at: "2027-01-01T07:21:10Z",
  objectID: "101",
  title: "Tide tables",
  url: "https://tides.example.com/tables?a=1&b=2",
};
const TEXT_STORY = {
  author: "grace",
  created_at: "2027-01-01T06:00:00Z",
  objectID: "102",
  story_text: "First thought<p>Second thought",
  title: "Ask HN: Which tide tables?",
};

function mockFetch(responses: Record<string, Response>) {
  return mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const { hostname } = new URL(String(input));
    return responses[hostname] ?? new Response("Not found", { status: 404 });
  });
}

afterEach(() => mock.restoreAll());

it("looks up the stories on a page in one request", async () => {
  const fetchMock = mockFetch({
    "hacker-news.firebaseio.com": Response.json([101, 102]),
    "hn.algolia.com": Response.json({
      hits: [LINK_STORY],
    }),
  });
  const response = await fetchHackerNewsStories("show", {}, { policy });
  const [listUrl, storiesUrl] = fetchMock.mock.calls.map(call => new URL(String(call.arguments[0])));

  assert.equal(listUrl!.pathname, "/v0/showstories.json");
  assert.equal(storiesUrl!.searchParams.get("tags"), "story,(story_101,story_102)");
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.deepEqual(await response.json(), {
    hits: [LINK_STORY],
    listedIds: [101, 102],
  });
});

it("asks for no more stories than the page shows", async () => {
  const fetchMock = mockFetch({
    "hacker-news.firebaseio.com": Response.json(Array.from({ length: 500 }, (_, index) => index + 1)),
    "hn.algolia.com": Response.json({ hits: [] }),
  });
  await fetchHackerNewsStories("news", {}, { policy });
  const storiesUrl = new URL(String(fetchMock.mock.calls[1]!.arguments[0]));

  assert.equal(storiesUrl.searchParams.get("tags")!.match(/story_/g)!.length, 30);
  assert.equal(storiesUrl.searchParams.get("hitsPerPage"), "30");
});

it("hands back a failed list so the poller can report it", async () => {
  const fetchMock = mockFetch({
    "hacker-news.firebaseio.com": new Response("Busy", { status: 503 }),
  });

  assert.equal((await fetchHackerNewsStories("newest", {}, { policy })).status, 503);
  assert.equal(fetchMock.mock.callCount(), 1);
});

it("keeps a story's link and discussion apart", () => {
  const feed = parseHackerNewsStories({
    hits: [LINK_STORY],
    listedIds: [101],
  }, "show");
  const [story] = feed.items;

  assert.equal(feed.title, "Hacker News: Show HN");
  assert.equal(feed.link, "https://news.ycombinator.com/show");
  assert.equal(story!.link, LINK_STORY.url);
  assert.equal(story!.comments, "https://news.ycombinator.com/item?id=101");
  assert.equal(story!.guid, "https://news.ycombinator.com/item?id=101");
  assert.equal(story!.creator, "ada");
  assert.equal(story!.isoDate, "2027-01-01T07:21:10Z");
  assert.equal(story!.content, `<p>Links to <a href="https://tides.example.com/tables?a=1&amp;b=2">tides.example.com</a></p>`);
});

it("puts stories in the page's order", () => {
  const { items } = parseHackerNewsStories({
    hits: [LINK_STORY, TEXT_STORY],
    listedIds: [102, 101],
  }, "news");
  assert.deepEqual(items.map(({ title }) => title), [TEXT_STORY.title, LINK_STORY.title]);
});

it("still counts a story as listed when its details are missing", () => {
  const { items, listedGuids } = parseHackerNewsStories({
    hits: [LINK_STORY],
    listedIds: [101, 102],
  }, "news");

  assert.equal(items.length, 1);
  assert.deepEqual(listedGuids, ["https://news.ycombinator.com/item?id=101", "https://news.ycombinator.com/item?id=102"]);
});

it("doesn't count stories further down than the page shows as listed", () => {
  const { listedGuids } = parseHackerNewsStories({
    hits: [],
    listedIds: Array.from({ length: 500 }, (_, index) => index),
  }, "show");
  assert.equal(listedGuids.length, 30);
});

it("links a story without a website to its discussion", () => {
  const [story] = parseHackerNewsStories({
    hits: [TEXT_STORY],
    listedIds: [102],
  }, "news").items;

  assert.equal(story!.link, "https://news.ycombinator.com/item?id=102");
  assert.equal(story!.content, "<p>First thought<p>Second thought");
});

it("doesn't link to addresses that aren't web pages", () => {
  const [story] = parseHackerNewsStories({
    hits: [
      { ...LINK_STORY, url: "javascript:alert(1)" },
    ],
    listedIds: [101],
  }, "news").items;

  assert.equal(story!.link, "https://news.ycombinator.com/item?id=101");
  assert.equal(story!.content, undefined);
});

it("keeps the discussion address an RSS feed gives", async () => {
  const feed = await parseFeed(`<rss version="2.0"><channel><title>Hacker News</title><item>
    <title>Tide tables</title>
    <comments>https://news.ycombinator.com/item?id=101</comments>
  </item></channel></rss>`);

  assert.equal(feed.items[0]!.comments, "https://news.ycombinator.com/item?id=101");
});
