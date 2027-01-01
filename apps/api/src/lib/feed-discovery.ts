import type { NetworkPolicy } from "./ssrf.js";
import { getHackerNewsPage, getHackerNewsPageUrl } from "@rss-boi/shared";
import { decodeHtmlEntities } from "./downloads.js";
import { HttpError } from "./errors.js";
import { PrivateAddressError, readBytesWithLimit, safeFetch } from "./ssrf.js";

// Matches the worker's limits, so anything accepted here can also be polled.
const DEFAULT_TIMEOUT_SECONDS = 15;
const MAX_DOCUMENT_BYTES = 10_000_000;
const MAX_CANDIDATES = 3;

const FEED_LINK_TYPES = new Set([
  "application/atom+xml",
  "application/feed+json",
  "application/rdf+xml",
  "application/rss+xml",
]);

interface DiscoveryOptions {
  policy: NetworkPolicy;
  timeoutSeconds?: number | null | undefined;
}

interface FetchedDocument {
  body: string;
  contentType: string;
  url: string;
}

async function fetchDocument(url: string, { policy, timeoutSeconds }: DiscoveryOptions): Promise<FetchedDocument> {
  try {
    const response = await safeFetch(url, {
      signal: AbortSignal.timeout((timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS) * 1000),
    }, { policy });

    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError(422, `That site answered with an error (${response.status}), so its feed couldn't be checked.`);
    }

    return {
      body: (await readBytesWithLimit(response, MAX_DOCUMENT_BYTES)).toString("utf8"),
      contentType: response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "",
      url: response.url || url,
    };
  }
  catch (error) {
    if (error instanceof HttpError)
      throw error;

    if (error instanceof PrivateAddressError)
      throw new HttpError(422, "That address is on a private network. Whoever runs this server can allow it with ALLOW_PRIVATE_HOSTS.");

    if (error instanceof Error && error.name === "TimeoutError")
      throw new HttpError(422, "That site took too long to answer. Try again, or allow it longer in Advanced options.");

    throw new HttpError(422, "Couldn't reach that address. Check it and try again.");
  }
}

/** Skip a byte order mark, the XML declaration, comments and a doctype to reach the first element. */
function getRootElement(source: string) {
  let rest = source.replace(/^\uFEFF/, "").trimStart();

  for (;;) {
    const terminator = rest.startsWith("<?")
      ? "?>"
      : rest.startsWith("<!--")
        ? "-->"
        : rest.startsWith("<!")
          ? ">"
          : null;

    if (!terminator)
      return rest.match(/^<([\w:-]+)/)?.[1]?.toLowerCase() ?? null;

    const end = rest.indexOf(terminator);

    if (end === -1)
      return null;

    rest = rest.slice(end + terminator.length).trimStart();
  }
}

function isFeed({ body, contentType }: FetchedDocument) {
  if (body.trimStart().startsWith("{")) {
    try {
      const { items, version } = JSON.parse(body) as { items?: unknown; version?: unknown };
      return (typeof version === "string" && version.startsWith("https://jsonfeed.org/version/"))
        || (["application/feed+json", "application/json"].includes(contentType) && Array.isArray(items));
    }
    catch {
      return false;
    }
  }

  const root = getRootElement(body)?.split(":").at(-1);
  return root === "rss" || root === "feed" || root === "rdf";
}

function getAttributes(tag: string) {
  const attributes = new Map<string, string>();

  // The lookbehind keeps this linear: without it, a long run of name
  // characters is scanned again from every position in it.
  for (const [, name, doubleQuoted, singleQuoted, unquoted] of tag.matchAll(/(?<![\w:-])([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g))
    attributes.set(name!.toLowerCase(), decodeHtmlEntities(doubleQuoted ?? singleQuoted ?? unquoted ?? "").trim());

  return attributes;
}

/** The attributes of each `<name>` tag. Walks the page once, however it is malformed. */
function* findTags(html: string, name: string) {
  const opening = new RegExp(`<${name}\\s`, "gi");

  while (opening.test(html)) {
    const end = html.indexOf(">", opening.lastIndex);

    if (end === -1)
      return;

    yield getAttributes(html.slice(opening.lastIndex, end));
    opening.lastIndex = end;
  }
}

/** Feeds the page advertises with `<link rel="alternate">`, with comment feeds last. */
function getLinkedFeeds({ body, url }: FetchedDocument) {
  const feeds = new Map<string, boolean>();
  const [base] = findTags(body, "base");
  const baseHref = base?.get("href") ?? "";
  const baseUrl = URL.canParse(baseHref, url)
    ? new URL(baseHref, url).toString()
    : url;

  for (const attributes of findTags(body, "link")) {
    const href = attributes.get("href");
    const isAlternate = attributes.get("rel")?.toLowerCase().split(/\s+/).includes("alternate");

    if (!href || !isAlternate || !FEED_LINK_TYPES.has(attributes.get("type")?.toLowerCase() ?? "") || !URL.canParse(href, baseUrl))
      continue;

    const isCommentFeed = /comments/i.test(`${href} ${attributes.get("title") ?? ""}`);
    feeds.set(new URL(href, baseUrl).toString(), isCommentFeed);
  }

  return [...feeds]
    .sort(([, left], [, right]) => Number(left) - Number(right))
    .map(([feedUrl]) => feedUrl)
    .slice(0, MAX_CANDIDATES);
}

/**
 * Work out which feed an address means: the address itself when it is a feed,
 * or the feed its web page links to. Rejects with a message for the reader when
 * there is nothing to subscribe to.
 */
export async function resolveFeedUrl(url: string, options: DiscoveryOptions): Promise<string> {
  const hackerNewsPage = getHackerNewsPage(url);

  // The worker builds these feeds itself. The page only links to an RSS feed
  // of the front page, whichever page it is.
  if (hackerNewsPage)
    return getHackerNewsPageUrl(hackerNewsPage);

  const document = await fetchDocument(url, options);

  if (isFeed(document))
    return url;

  for (const candidate of getLinkedFeeds(document)) {
    try {
      if (isFeed(await fetchDocument(candidate, options)))
        return candidate;
    }
    catch {
      // A dead link shouldn't stop the page's other feeds from being tried.
    }
  }

  throw new HttpError(422, "There's no feed at that address. Look for an RSS or Atom link on the site and paste that instead.");
}
