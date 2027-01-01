import type { EntryDto, EntryListItemDto } from "@rss-boi/shared";

export function getEntryLabel(entry: Pick<EntryDto, "title" | "url">) {
  return entry.title ?? entry.url ?? "Untitled post";
}

export function getEntryPreview(entry: EntryListItemDto) {
  return entry.preview || "No summary.";
}

export function getEntryArticleHtml(entry: EntryDto) {
  if (entry.contentHtml)
    return entry.contentHtml;

  const summary = entry.summary?.trim() || "This post was published without any article text.";
  return summary.startsWith("<")
    ? summary
    : `<p>${summary}</p>`;
}

export function getEntryImageHtml(entry: EntryDto) {
  return [entry.contentHtml, entry.summary].filter((value): value is string => !!value).join("\n");
}

function decodeHtmlAttribute(value: string) {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

export function getImageSourcesFromHtml(html: string) {
  if (typeof DOMParser !== "undefined") {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    return Array.from(parsed.images)
      .map(image => image.currentSrc || image.src)
      .filter((source): source is string => !!source);
  }

  return Array.from(html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi))
    .map(match => match[1])
    .filter((source): source is string => !!source)
    .map(decodeHtmlAttribute);
}

export function getEntryFeedLabel(entry: Pick<EntryDto, "feed">, feedLabelsByFeedId: ReadonlyMap<string, string>) {
  return feedLabelsByFeedId.get(entry.feed.id) ?? entry.feed.title ?? "Untitled feed";
}

/** Newest first with undated posts leading, then by id: the order the API lists posts in. */
function compareEntries(left: Pick<EntryDto, "id" | "publishedAt">, right: Pick<EntryDto, "id" | "publishedAt">) {
  const time = ({ publishedAt }: Pick<EntryDto, "publishedAt">) => publishedAt
    ? new Date(publishedAt).getTime()
    : Number.POSITIVE_INFINITY;
  const [leftTime, rightTime] = [
    time(left),
    time(right),
  ];

  if (leftTime !== rightTime) {
    return leftTime > rightTime
      ? -1
      : 1;
  }

  return left.id === right.id
    ? 0
    : left.id > right.id
      ? -1
      : 1;
}

/** An open article with what a refresh of the list can change about it, which its own cached copy misses. */
export function withListState(article: EntryDto, listItem: EntryListItemDto | null): EntryDto {
  if (!listItem || (listItem.isDelisted === article.isDelisted && listItem.isRead === article.isRead))
    return article;

  return { ...article, isDelisted: listItem.isDelisted, isRead: listItem.isRead };
}

/** A ranked list can shift between loading one page and the next, which repeats stories that moved down. */
export function withoutRepeats(entries: EntryListItemDto[]) {
  return [
    ...new Map(entries.map(entry => [entry.id, entry])).values(),
  ];
}

/** Whether the loaded pages reach far enough to know where `entry` belongs in the list. */
export function isPositionLoaded(entries: EntryListItemDto[], entry: Pick<EntryDto, "id" | "publishedAt">, hasMore: boolean) {
  const last = entries.at(-1);
  return !hasMore || (!!last && compareEntries(entry, last) <= 0);
}

/**
 * The list with the open article in its place. Unread stops including an
 * article once it is read, and a restored link can point past the first page,
 * but previous and next still need to know where the reader is. A ranked list
 * can't say where a story missing from it belongs, so that one goes on top.
 */
export function withEntry(entries: EntryListItemDto[], entry: EntryListItemDto, { isRanked = false } = {}) {
  if (entries.some(item => item.id === entry.id))
    return entries;

  const index = isRanked
    ? 0
    : entries.findIndex(item => compareEntries(entry, item) < 0);
  return index === -1
    ? [...entries, entry]
    : [
        ...entries.slice(0, index),
        entry,
        ...entries.slice(index),
      ];
}

export function toListItem({ contentHtml, summary, ...entry }: EntryDto): EntryListItemDto {
  const text = new DOMParser().parseFromString(summary || contentHtml || "", "text/html").body.textContent ?? "";
  return {
    ...entry,
    preview: text.replace(/\s+/g, " ").trim().slice(0, 280),
  };
}

const weekdayFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", weekday: "long" });
const olderDayFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric" });

function getDayLabel(value: string | null, now: Date) {
  if (!value)
    return "No date";

  const date = new Date(value);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === now.toDateString())
    return "Today";

  if (date.toDateString() === yesterday.toDateString())
    return "Yesterday";

  return date.getFullYear() === now.getFullYear()
    ? weekdayFormat.format(date).replace(",", "")
    : olderDayFormat.format(date);
}

export interface EntryDayGroup {
  entries: EntryListItemDto[];
  label: string;
}

export function groupEntriesByDay(entries: EntryListItemDto[], now = new Date()): EntryDayGroup[] {
  const groups: EntryDayGroup[] = [];

  for (const entry of entries) {
    const label = getDayLabel(entry.publishedAt, now);
    const current = groups.at(-1);

    if (current?.label === label) {
      current.entries.push(entry);
    }
    else {
      groups.push({
        entries: [entry],
        label,
      });
    }
  }

  return groups;
}
