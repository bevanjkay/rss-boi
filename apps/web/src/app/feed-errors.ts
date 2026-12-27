// The worker stores whatever the fetch or the parser threw. Diagnostics shows
// that text as it is; everywhere else gets one of these.
const FEED_ERRORS: [pattern: RegExp, message: string][] = [
  [/ENOTFOUND|EAI_AGAIN|could not resolve/i, "Can't find this site. Its address may have changed."],
  [/private or reserved address/i, "This feed is on a private network that the server isn't allowed to reach."],
  [/timeout|timed out/i, "This site took too long to answer."],
  [/response (?:404|410)/i, "The feed is no longer at this address."],
  [/response (?:401|403)/i, "This site is turning RSS Boi away."],
  [/response 429/i, "This site is asking RSS Boi to check less often."],
  [/response 5\d\d/i, "This site is having problems."],
  [/too large|response exceeded/i, "This feed is too big to load."],
  [/\nLine: \d|not recognized|unable to parse|JSON/i, "What's at this address isn't a feed."],
  [/fetch failed|ECONNREFUSED|ECONNRESET|redirects|certificate/i, "Can't connect to this site."],
];

export function describeFeedError(error: string) {
  return FEED_ERRORS.find(([pattern]) => pattern.test(error))?.[1] ?? "This feed couldn't be checked.";
}

// Feed generators on a home network rarely have a certificate.
const LOCAL_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[^./:]+)(?:[:/]|$)/;

/** A web address as people type them ("kottke.org"), or null when it can't be one. */
export function normalizeAddress(input: string) {
  const text = input.trim().replace(/^feed:(?:\/\/)?(?=https?:)/i, "").replace(/^feed:\/\//i, "https://");
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(text)
    ? text
    : `${LOCAL_HOST.test(text)
      ? "http"
      : "https"}://${text}`;

  if (!text || /\s/.test(text) || !URL.canParse(address))
    return null;

  return /^https?:/i.test(address)
    ? address
    : null;
}
