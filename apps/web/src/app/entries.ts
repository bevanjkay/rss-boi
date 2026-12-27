import type { EntryDto, EntryListItemDto } from "@rss-boi/shared";

export function getEntryLabel(entry: Pick<EntryDto, "title" | "url">) {
  return entry.title ?? entry.url ?? "Untitled entry";
}

export function getEntryPreview(entry: EntryListItemDto) {
  return entry.preview || "No summary available.";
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
