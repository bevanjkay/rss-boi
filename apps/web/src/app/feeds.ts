import type { ReadingPreferences, SubscriptionDto } from "@rss-boi/shared";
import { describeFeedError } from "./feed-errors";
import { formatRelativeTime } from "./format";

export function isFeedFailing(subscription: SubscriptionDto) {
  return Boolean(subscription.feed.lastError) && subscription.feed.failureCount > 0;
}

export function getFeedHealth(subscription: SubscriptionDto) {
  if (isFeedFailing(subscription)) {
    const problem = describeFeedError(subscription.feed.lastError!);

    return {
      detail: subscription.feed.lastSuccessAt
        ? `${problem} Last updated ${formatRelativeTime(subscription.feed.lastSuccessAt)}.`
        : problem,
      label: "Failing",
      variant: "destructive" as const,
    };
  }

  if (subscription.feed.nextFetchAt && new Date(subscription.feed.nextFetchAt).getTime() <= Date.now() + 5000) {
    return {
      detail: "Checking for new posts now",
      label: "Queued",
      variant: "warning" as const,
    };
  }

  if (subscription.feed.lastSuccessAt) {
    return {
      detail: `Updated ${formatRelativeTime(subscription.feed.lastSuccessAt)}`,
      label: "Healthy",
      variant: "success" as const,
    };
  }

  return {
    detail: "Waiting for the first successful check",
    label: "Pending",
    variant: "secondary" as const,
  };
}

export function getFeedLabel(subscription: SubscriptionDto) {
  return subscription.displayName ?? subscription.feed.title ?? subscription.feed.url;
}

export function sortSubscriptions(subscriptions: SubscriptionDto[], feedSort: ReadingPreferences["feedSort"] = "alphabetical") {
  return [...subscriptions].sort((left, right) => {
    if (feedSort === "unread-first" && (left.unreadCount > 0) !== (right.unreadCount > 0)) {
      return left.unreadCount > 0
        ? -1
        : 1;
    }

    return getFeedLabel(left).localeCompare(getFeedLabel(right), undefined, { sensitivity: "base" });
  });
}
