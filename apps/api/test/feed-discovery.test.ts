import type { AddressInfo } from "node:net";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, it } from "node:test";
import { resolveFeedUrl } from "../src/lib/feed-discovery.js";
import { createNetworkPolicy } from "../src/lib/ssrf.js";

const RSS = `<?xml version="1.0"?>\n<!-- made by hand -->\n<rss version="2.0"><channel><title>Tides</title></channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Tides</title></feed>`;
const JSON_FEED = JSON.stringify({ version: "https://jsonfeed.org/version/1.1", title: "Tides", items: [] });

const PAGES: Record<string, { body: string; location?: string; status?: number; type: string }> = {
  "/atom": { body: ATOM, type: "application/atom+xml" },
  "/blog": {
    body: `<!doctype html><html><head>
      <link rel="stylesheet" href="/style.css">
      <link rel="alternate" type="application/rss+xml" title="Comments" href="/comments/feed">
      <link href='/feed?a=1&amp;b=2' type='application/rss+xml' rel='alternate'>
    </head></html>`,
    type: "text/html",
  },
  "/bad-entity": {
    body: `<link rel="stylesheet" title="&#1114112;&#xD800;"><link rel="alternate" type="application/rss+xml" href="/rss-as-html">`,
    type: "text/html",
  },
  "/based": {
    body: `<base href="/moved/"><link rel="alternate" type="application/atom+xml" href="latest.atom">`,
    type: "text/html",
  },
  "/hostile-attributes": { body: `<link ${"a".repeat(400_000)}>`, type: "text/html" },
  "/hostile-tags": {
    body: "<link ".repeat(400_000),
    type: "text/html",
  },
  "/broken-link": { body: `<link rel="alternate" type="application/rss+xml" href="/missing">`, type: "text/html" },
  "/comments/feed": { body: RSS, type: "application/rss+xml" },
  "/feed?a=1&b=2": { body: RSS, type: "application/rss+xml" },
  "/json": { body: JSON_FEED, type: "application/feed+json" },
  "/moved/": { body: `<link rel="alternate" type="application/atom+xml" href="latest.atom">`, type: "text/html" },
  "/moved/latest.atom": { body: ATOM, type: "application/atom+xml" },
  "/old-blog": {
    body: "",
    location: "/moved/",
    status: 302,
    type: "text/html",
  },
  "/plain": { body: "<html><head><title>No feed</title></head></html>", type: "text/html" },
  "/rss-as-html": { body: RSS, type: "text/html" },
};

let origin = "";
const policy = createNetworkPolicy({ allowPrivate: true });
const server = createServer((request, response) => {
  const page = PAGES[request.url!];
  response.writeHead(page
    ? page.status ?? 200
    : 404, {
    "Content-Type": page?.type ?? "text/html",
    ...(page?.location
      ? { Location: page.location }
      : {}),
  });
  response.end(page?.body ?? "<html>Not found</html>");
});

before(async () => {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

for (const path of ["/atom", "/json", "/rss-as-html"]) {
  it(`keeps ${path}, which is already a feed`, async () => {
    assert.equal(await resolveFeedUrl(`${origin}${path}`, { policy }), `${origin}${path}`);
  });
}

it("finds the feed a web page links to, ahead of its comments feed", async () => {
  assert.equal(await resolveFeedUrl(`${origin}/blog`, { policy }), `${origin}/feed?a=1&b=2`);
});

it("resolves links against the page a redirect ends on", async () => {
  assert.equal(await resolveFeedUrl(`${origin}/old-blog`, { policy }), `${origin}/moved/latest.atom`);
});

for (const path of ["/plain", "/broken-link"]) {
  it(`explains that ${path} has no feed`, async () => {
    await assert.rejects(resolveFeedUrl(`${origin}${path}`, { policy }), { message: /no feed at that address/i, statusCode: 422 });
  });
}

it("reports a page that answers with an error", async () => {
  await assert.rejects(resolveFeedUrl(`${origin}/nowhere`, { policy }), { message: /404/, statusCode: 422 });
});

it("reports an address that can't be reached", async () => {
  await assert.rejects(resolveFeedUrl("http://127.0.0.1:1/", { policy }), { message: /couldn't reach/i, statusCode: 422 });
});

it("doesn't fetch private addresses unless they are allowed", async () => {
  await assert.rejects(
    resolveFeedUrl(`${origin}/atom`, {
      policy: createNetworkPolicy({}),
    }),
    { message: /private network/i, statusCode: 422 },
  );
});

it("resolves links against the page's <base>", async () => {
  assert.equal(await resolveFeedUrl(`${origin}/based`, { policy }), `${origin}/moved/latest.atom`);
});

it("carries on past character references that don't exist", async () => {
  assert.equal(await resolveFeedUrl(`${origin}/bad-entity`, { policy }), `${origin}/rss-as-html`);
});

for (const path of ["/hostile-attributes", "/hostile-tags"]) {
  it(`reads ${path} without holding up the server`, async () => {
    const start = performance.now();
    await assert.rejects(resolveFeedUrl(`${origin}${path}`, { policy }), { statusCode: 422 });
    assert.ok(performance.now() - start < 1000);
  });
}
