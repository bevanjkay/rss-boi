import type { HackerNewsPage } from "@rss-boi/shared";
import type { SafeFetchOptions } from "./ssrf.js";
import { getHackerNewsListUrl, getHackerNewsStoriesUrl } from "@rss-boi/shared";
import { readBytesWithLimit, safeFetch } from "./ssrf.js";

const MAX_BYTES = 10_000_000;

async function readJson(response: Response) {
  return JSON.parse((await readBytesWithLimit(response, MAX_BYTES)).toString("utf8"));
}

/** The details of a page's stories together with its list of them, or whichever response failed. */
export async function fetchHackerNewsStories(page: HackerNewsPage, init: RequestInit, options: SafeFetchOptions): Promise<Response> {
  const listResponse = await safeFetch(getHackerNewsListUrl(page), init, options);

  if (!listResponse.ok)
    return listResponse;

  const listedIds: number[] = await readJson(listResponse);
  const storiesResponse = await safeFetch(getHackerNewsStoriesUrl(page, listedIds), init, options);

  if (!storiesResponse.ok)
    return storiesResponse;

  const { hits } = await readJson(storiesResponse);
  return Response.json({ hits, listedIds });
}
