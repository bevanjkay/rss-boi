import assert from "node:assert/strict";
import { it } from "node:test";
import { describeFeedError, normalizeAddress } from "../src/app/feed-errors";

const CASES: [raw: string, plain: RegExp][] = [
  ["getaddrinfo ENOTFOUND nightshift.example.com", /can't find this site/i],
  ["getaddrinfo EAI_AGAIN nightshift.example.com", /can't find this site/i],
  ["fetch failed", /can't connect/i],
  ["The operation was aborted due to timeout", /too long to answer/i],
  ["Unexpected response 404", /no longer at this address/i],
  ["Unexpected response 410", /no longer at this address/i],
  ["Unexpected response 403", /turning RSS Boi away/i],
  ["Unexpected response 429", /check less often/i],
  ["Unexpected response 503", /having problems/i],
  ["Feed not recognized as RSS 1 or 2.", /isn't a feed/i],
  ["Unexpected close tag\nLine: 5\nColumn: 7\nChar: >", /isn't a feed/i],
  ["Refusing to fetch private or reserved address: 10.0.0.9", /private network/i],
  ["Response exceeded 10000000 bytes", /too big/i],
  ["Something nobody has seen before", /couldn't be checked/i],
];

for (const [raw, plain] of CASES) {
  it(`explains "${raw.split("\n")[0]}" without repeating it`, () => {
    const message = describeFeedError(raw);
    assert.match(message, plain);
    assert.doesNotMatch(message, /ENOTFOUND|EAI_AGAIN|bytes|\d{3}|Line:/);
  });
}

it("accepts addresses the way people type them", () => {
  assert.equal(normalizeAddress(" kottke.org "), "https://kottke.org");
  assert.equal(normalizeAddress("example.com/feed.xml"), "https://example.com/feed.xml");
  assert.equal(normalizeAddress("http://example.com"), "http://example.com");
  assert.equal(normalizeAddress("192.168.86.199:1200/feed"), "http://192.168.86.199:1200/feed");
  assert.equal(normalizeAddress("rsshub:1200/feed"), "http://rsshub:1200/feed");
  assert.equal(normalizeAddress("feed://example.com/rss"), "https://example.com/rss");
});

it("rejects what can't be an address", () => {
  assert.equal(normalizeAddress(""), null);
  assert.equal(normalizeAddress("my favourite blog"), null);
  assert.equal(normalizeAddress("ftp://example.com"), null);
});
