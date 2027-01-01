import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { resolveFeedUrl } from "../src/lib/feed-discovery.js";
import { decodeRankedCursor, encodeRankedCursor, fetchHackerNewsComments, getHackerNewsStories, parseHackerNewsComments } from "../src/lib/hacker-news.js";
import { createNetworkPolicy } from "../src/lib/ssrf.js";

const policy = createNetworkPolicy({ allowPrivate: true });

function comment(id: number, { author = "ada", children = [], text = `Comment ${id}` }: {
  author?: string | null;
  children?: unknown[];
  text?: string | null;
} = {}) {
  return {
    author,
    children,
    created_at: "2027-01-01T07:21:10.000Z",
    id,
    text,
  };
}

afterEach(() => mock.restoreAll());

const PAGES: [address: string, feedUrl: string][] = [
  ["https://news.ycombinator.com/", "https://news.ycombinator.com/news"],
  ["http://news.ycombinator.com/news?p=2", "https://news.ycombinator.com/news"],
  ["https://news.ycombinator.com/newest", "https://news.ycombinator.com/newest"],
  ["https://news.ycombinator.com/show/", "https://news.ycombinator.com/show"],
];

for (const [address, feedUrl] of PAGES) {
  it(`reads ${address} as a Hacker News page, without fetching it`, async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => new Response(""));
    assert.equal(await resolveFeedUrl(address, { policy }), feedUrl);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
}

it("leaves Hacker News's own RSS feed alone", async () => {
  mock.method(globalThis, "fetch", async () => new Response("<rss></rss>"));
  assert.equal(await resolveFeedUrl("https://news.ycombinator.com/rss", { policy }), "https://news.ycombinator.com/rss");
});

it("puts threads in Hacker News's order, with any it doesn't rank last", () => {
  const { comments } = parseHackerNewsComments({
    children: [
      comment(1),
      comment(2),
      comment(3),
    ],
  }, [3, 1]);
  assert.deepEqual(comments.map(({ id }) => id), [3, 1, 2]);
});

it("counts replies and wraps the opening paragraph", () => {
  const { comments, count } = parseHackerNewsComments({
    children: [
      comment(1, {
        children: [
          comment(2, { text: "One<p>Two" }),
        ],
      }),
      comment(3, { text: "<pre><code>x</code></pre>" }),
    ],
  }, []);

  assert.equal(count, 3);
  assert.equal(comments[0]!.replies[0]!.html, "<p>One</p><p>Two</p>");
  assert.equal(comments[1]!.html, "<pre><code>x</code></pre>");
});

it("strips anything Hacker News doesn't let people write", () => {
  const { comments } = parseHackerNewsComments({
    children: [
      comment(1, { text: `Hi <img src="x" onerror="alert(1)"><a href="javascript:alert(1)" onclick="alert(1)">there</a><script>alert(1)</script>` }),
    ],
  }, []);

  assert.equal(comments[0]!.html, "<p>Hi <a>there</a></p>");
});

it("keeps a deleted comment only to hold its replies", () => {
  const deleted = { author: null, text: null };
  const { comments, count } = parseHackerNewsComments({
    children: [
      comment(1, deleted),
      comment(2, {
        ...deleted,
        children: [
          comment(3),
        ],
      }),
    ],
  }, []);

  assert.deepEqual(comments.map(({ html, id }) => ({ html, id })), [
    { html: null, id: 2 },
  ]);
  assert.equal(count, 1);
});

it("shows comments even when their order can't be fetched", async () => {
  mock.method(globalThis, "fetch", async (input: string) => input.includes("algolia")
    ? Response.json({
        children: [
          comment(1),
        ],
      })
    : new Response("Busy", { status: 503 }));

  assert.equal((await fetchHackerNewsComments(101, { policy })).count, 1);
});

it("explains when the comments can't be fetched", async () => {
  mock.method(globalThis, "fetch", async () => new Response("Busy", { status: 503 }));
  await assert.rejects(fetchHackerNewsComments(101, { policy }), { message: /hacker news/i, statusCode: 422 });
});

it("treats a story that isn't indexed yet as having no comments", async () => {
  mock.method(globalThis, "fetch", async () => new Response("{}", { status: 404 }));
  assert.deepEqual(await fetchHackerNewsComments(101, { policy }), { comments: [], count: 0 });
});

function mockStories(ok = true) {
  return mock.method(globalThis, "fetch", async (input: string) => {
    if (!ok)
      return new Response("Busy", { status: 503 });

    return Response.json(input.includes("firebaseio")
      ? [102, 101]
      : {
          hits: [
            { objectID: "101", title: "First" },
            { objectID: "102", title: "Second" },
          ],
        });
  });
}

it("lists stories in the page's order, fetching once for everyone reading it", async () => {
  const fetchMock = mockStories();
  const [first, second] = await Promise.all([
    getHackerNewsStories("show", { policy }),
    getHackerNewsStories("show", { policy }),
  ]);
  await getHackerNewsStories("show", { policy });

  assert.deepEqual(first.items.map(({ title }) => title), ["Second", "First"]);
  assert.equal(second, first);
  assert.equal(fetchMock.mock.callCount(), 2);
});

it("tries again after a page couldn't be fetched", async () => {
  mockStories(false);
  await assert.rejects(getHackerNewsStories("newest", { policy }), /503/);
  mock.restoreAll();
  mockStories();

  assert.equal((await getHackerNewsStories("newest", { policy })).items.length, 2);
});

function mockLongList(length: number) {
  return mock.method(globalThis, "fetch", async (input: string) => Response.json(input.includes("firebaseio")
    ? Array.from({ length }, (_, index) => index + 1)
    : {
        hits: [
          ...new URL(input).searchParams.get("tags")!.matchAll(/story_(\d+)/g),
        ].map(([, id]) => ({ objectID: id, title: id })),
      }));
}

it("carries on down the page from where the last one stopped", async () => {
  mockLongList(70);
  const last = await getHackerNewsStories("news", { offset: 60, policy });
  const middle = await getHackerNewsStories("news", { offset: 30, policy });

  assert.deepEqual([middle.items[0]!.title, middle.items.length, middle.nextOffset], ["31", 30, 60]);
  assert.deepEqual([last.items[0]!.title, last.items.length, last.nextOffset], ["61", 10, null]);
});

it("ends the list when it has shrunk past where the last page stopped", async () => {
  mockLongList(70);
  const { items, nextOffset } = await getHackerNewsStories("news", { offset: 90, policy });
  assert.deepEqual({ items, nextOffset }, { items: [], nextOffset: null });
});

it("ends the list when only job ads are left on it", async () => {
  mock.method(globalThis, "fetch", async (input: string) => Response.json(input.includes("firebaseio")
    ? Array.from({ length: 121 }, (_, index) => index + 1)
    : { hits: [] }));
  const { items, nextOffset } = await getHackerNewsStories("news", { offset: 120, policy });
  assert.deepEqual({ items, nextOffset }, { items: [], nextOffset: null });
});

it("reads back only the cursors it makes for ranked pages", () => {
  assert.equal(decodeRankedCursor(encodeRankedCursor(30)), 30);

  for (const cursor of [
    "",
    "rank:0",
    "rank:-30",
    "rank:1e3",
    "rank:9999",
    "MTcwMDpjbG9uZw",
  ])
    assert.equal(decodeRankedCursor(cursor), null);
});
