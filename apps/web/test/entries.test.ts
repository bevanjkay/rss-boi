import type { EntryDto, EntryListItemDto } from "@rss-boi/shared";
import assert from "node:assert/strict";
import { it } from "node:test";
import { groupEntriesByDay, isPositionLoaded, withEntry, withListState, withoutRepeats } from "../src/app/entries";

function entry(id: string, publishedAt: string | null): EntryListItemDto {
  return {
    author: null,
    feed: {
      id: "feed",
      siteUrl: null,
      title: null,
    },
    id,
    isDelisted: false,
    isRead: false,
    preview: "",
    publishedAt,
    title: id,
    url: null,
  };
}

const newest = entry("newest", "2026-12-28T09:00:00.000Z");
const middle = entry("middle", "2026-12-27T09:00:00.000Z");
const oldest = entry("oldest", "2026-12-20T09:00:00.000Z");
const undated = entry("undated", null);
const ids = (entries: EntryListItemDto[]) => entries.map(item => item.id);

it("puts an open article back where it was once a refresh drops it from the list", () => {
  assert.deepEqual(ids(withEntry([newest, oldest], middle)), ["newest", "middle", "oldest"]);
  assert.deepEqual(ids(withEntry([middle, oldest], newest)), ["newest", "middle", "oldest"]);
  assert.deepEqual(ids(withEntry([newest, middle], oldest)), ["newest", "middle", "oldest"]);
});

it("keeps undated posts first, as the API does", () => {
  assert.deepEqual(ids(withEntry([newest, oldest], undated)), ["undated", "newest", "oldest"]);
  assert.deepEqual(ids(withEntry([undated, newest], middle)), ["undated", "newest", "middle"]);
});

it("breaks ties on id, newest id first", () => {
  const a = entry("a", middle.publishedAt);
  const c = entry("c", middle.publishedAt);
  assert.deepEqual(ids(withEntry([c, a], entry("b", middle.publishedAt))), ["c", "b", "a"]);
});

it("puts an open story that isn't in a ranked list at the top", () => {
  assert.deepEqual(ids(withEntry([oldest, middle], newest, { isRanked: true })), ["newest", "oldest", "middle"]);
  assert.deepEqual(ids(withEntry([newest, middle], oldest, { isRanked: true })), ["oldest", "newest", "middle"]);
});

it("lists a story once when it moves down a ranked page between loads", () => {
  assert.deepEqual(ids(withoutRepeats([newest, middle, oldest, middle])), ["newest", "middle", "oldest"]);
});

it("takes what a refresh can change about an open article from the list", () => {
  const { preview, ...rest } = middle;
  const article: EntryDto = {
    ...rest,
    commentsUrl: null,
    contentHtml: null,
    isDelisted: true,
    summary: preview,
  };
  const updated = withListState(article, { ...middle, isRead: true });

  assert.equal(updated.isDelisted, false);
  assert.equal(updated.isRead, true);
  assert.equal(withListState(article, { ...middle, isDelisted: true }), article);
  assert.equal(withListState(article, null), article);
});

it("leaves the list alone when the article is already in it", () => {
  const list = [newest, middle];
  assert.equal(withEntry(list, middle), list);
});

it("only trusts a position once the list reaches past it", () => {
  assert.equal(isPositionLoaded([newest, middle], oldest, true), false);
  assert.equal(isPositionLoaded([newest, middle], oldest, false), true);
  assert.equal(isPositionLoaded([newest, oldest], middle, true), true);
  assert.equal(isPositionLoaded([], middle, true), false);
});

it("groups posts under the day they were published", () => {
  const now = new Date(2026, 11, 28, 12);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  const groups = groupEntriesByDay([
    undated,
    entry("a", at(28, 9)),
    entry("b", at(28, 1)),
    entry("c", at(27, 23)),
    entry("d", at(24, 8)),
    entry("e", new Date(2025, 11, 24, 8).toISOString()),
  ], now);

  assert.deepEqual(groups.map(group => [
    group.label,
    ids(group.entries),
  ]), [
    [
      "No date",
      ["undated"],
    ],
    [
      "Today",
      ["a", "b"],
    ],
    [
      "Yesterday",
      ["c"],
    ],
    [
      "Thursday 24 December",
      ["d"],
    ],
    [
      "24 December 2025",
      ["e"],
    ],
  ]);
});
