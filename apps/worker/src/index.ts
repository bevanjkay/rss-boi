import type { Prisma } from "../../../prisma/generated/client/index.js";
import type { ParsedFeed } from "./poller/parse-feed.js";
import process from "node:process";
import { getHackerNewsPage, parseHackerNewsStories } from "@rss-boi/shared";
import pino from "pino";
import { env, networkPolicy } from "./config.js";
import { prisma } from "./db.js";
import { delistMissingEntries } from "./poller/delist-entries.js";
import { fetchFeed, readFeedBody } from "./poller/fetch-feed.js";
import { parseFeed } from "./poller/parse-feed.js";
import { computeEffectiveFetchTimeout, computeEffectiveInterval, getDueFeeds, setNextFetch } from "./poller/scheduler.js";
import { upsertFeedContent } from "./poller/upsert-entries.js";

const logger = pino({
  level: env.LOG_LEVEL ?? (env.NODE_ENV === "development"
    ? "debug"
    : "info"),
  name: "rss-boi-worker",
});
const MAX_STORED_RESPONSE_CHARS = 100_000;

function truncateResponseBody(body: string): string {
  return body.length > MAX_STORED_RESPONSE_CHARS
    ? `${body.slice(0, MAX_STORED_RESPONSE_CHARS)}\n\n[truncated]`
    : body;
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      message: error.message,
      name: error.name,
      stack: error.stack,
    };
  }

  return {
    value: error,
  };
}

async function processFeed(feedId: string) {
  const feed = await prisma.feed.findUnique({
    where: { id: feedId },
  });

  if (!feed)
    return;

  const interval = await computeEffectiveInterval(feed.id);

  if (interval === null) {
    logger.info({ feedId: feed.id, feedUrl: feed.url }, "Skipping feed with no active subscriptions");
    await setNextFetch(feed.id, null);
    return;
  }

  let responseBody: string | null = null;
  let responseContentType: string | null = null;
  let responseStatus: number | null = null;

  try {
    const fetchTimeout = await computeEffectiveFetchTimeout(feed.id);
    logger.info({
      feedId: feed.id,
      feedUrl: feed.url,
      fetchTimeoutSeconds: fetchTimeout,
      intervalMinutes: interval,
    }, "Refreshing feed");
    const response = await fetchFeed(feed, fetchTimeout, networkPolicy);
    responseStatus = response.status;
    responseContentType = response.headers.get("content-type");
    logger.debug({ feedId: feed.id, responseContentType, responseStatus }, "Feed response received");

    if (response.status === 304) {
      const fetchedAt = new Date();
      const feedUpdate: Prisma.FeedUpdateInput = {
        lastFetchedAt: fetchedAt,
        lastSuccessAt: fetchedAt,
        lastError: null,
        failureCount: 0,
        lastResponseContentType: responseContentType,
        lastResponseStatus: responseStatus,
      };

      await prisma.feed.update({
        where: { id: feed.id },
        data: feedUpdate,
      });
      logger.info({ feedId: feed.id, responseStatus }, "Feed not modified");
      await setNextFetch(feed.id, interval, 0);
      return;
    }

    const rawBody = await readFeedBody(response);
    responseBody = truncateResponseBody(rawBody);

    if (!response.ok)
      throw new Error(`Unexpected response ${response.status}`);

    const hackerNewsPage = getHackerNewsPage(feed.url);
    const parsed: ParsedFeed = hackerNewsPage
      ? parseHackerNewsStories(JSON.parse(rawBody), hackerNewsPage)
      : await parseFeed(rawBody, responseContentType);
    logger.info({ feedId: feed.id, itemCount: parsed.items.length, responseStatus }, "Feed parsed successfully");

    if (parsed.items.length === 0) {
      logger.warn({ feedId: feed.id }, "Feed returned zero items — keeping existing entries");

      const fetchedAt = new Date();
      const feedUpdate: Prisma.FeedUpdateInput = {
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        lastFetchedAt: fetchedAt,
        lastSuccessAt: fetchedAt,
        lastError: null,
        failureCount: 0,
        lastResponseBody: null,
        lastResponseContentType: responseContentType,
        lastResponseStatus: responseStatus,
      };

      await prisma.feed.update({
        where: { id: feed.id },
        data: feedUpdate,
      });

      await setNextFetch(feed.id, interval, 0);
      return;
    }

    const upsertResult = await upsertFeedContent(feed.id, parsed);

    if (parsed.listedGuids) {
      const deleted = await delistMissingEntries(feed.id, parsed.listedGuids);
      logger.debug({ deleted, feedId: feed.id }, "Cleared stories that left the page a week ago");
    }

    const fetchedAt = new Date();
    const feedUpdate: Prisma.FeedUpdateInput = {
      title: parsed.title ?? feed.title,
      siteUrl: parsed.link ?? feed.siteUrl,
      description: parsed.description ?? feed.description,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      lastFetchedAt: fetchedAt,
      lastSuccessAt: fetchedAt,
      lastError: null,
      failureCount: 0,
      lastResponseBody: null,
      lastResponseContentType: responseContentType,
      lastResponseStatus: responseStatus,
    };

    await prisma.feed.update({
      where: { id: feed.id },
      data: feedUpdate,
    });

    logger.info({
      feedId: feed.id,
      itemCount: parsed.items.length,
      skipped: upsertResult.skipped,
      upserted: upsertResult.upserted,
    }, "Feed stored successfully");

    if (upsertResult.skipped > 0)
      logger.warn({ feedId: feed.id, skipped: upsertResult.skipped }, "Some feed items could not be stored");

    await setNextFetch(feed.id, interval, 0);
  }
  catch (error) {
    logger.error({
      error: serializeError(error),
      feedId: feed.id,
      feedUrl: feed.url,
    }, "Failed to refresh feed");

    const feedUpdate: Prisma.FeedUpdateInput = {
      lastFetchedAt: new Date(),
      lastError: error instanceof Error
        ? error.message
        : "Unknown error",
      lastResponseBody: responseBody,
      lastResponseContentType: responseContentType,
      lastResponseStatus: responseStatus,
      failureCount: {
        increment: 1,
      },
    };

    const updatedFeed = await prisma.feed.update({
      where: { id: feed.id },
      data: feedUpdate,
    });

    await setNextFetch(feed.id, interval, updatedFeed.failureCount);
  }
}

async function tick() {
  const dueFeeds = await getDueFeeds();
  logger.debug({ dueFeedCount: dueFeeds.length }, "Worker tick");

  for (const feed of dueFeeds)
    await processFeed(feed.id);
}

const shutdownController = new AbortController();

function interruptibleSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    let timer: ReturnType<typeof setTimeout>;

    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };

    timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function main() {
  logger.info({ env: env.NODE_ENV, logLevel: logger.level }, "Worker started");

  while (!shutdownController.signal.aborted) {
    try {
      await tick();
    }
    catch (error) {
      logger.error({
        error: serializeError(error),
      }, "Worker tick failed");
    }

    if (shutdownController.signal.aborted)
      break;

    await interruptibleSleep(30_000, shutdownController.signal);
  }

  logger.info("Worker stopped; disconnecting");
  await prisma.$disconnect();
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info({ signal }, "Received shutdown signal");
    shutdownController.abort();
  });
}

void main()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error({
      error: serializeError(error),
    }, "Worker crashed");
    process.exit(1);
  });
