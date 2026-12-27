import { useQuery } from "@tanstack/react-query";
import { Plus, Rss } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-context";
import { EmptyState, LoadError, LoadingNotice, PageHeader } from "./common";
import { getFeedHealth, getFeedLabel, isFeedFailing, sortSubscriptions } from "./feeds";
import { READER_STALE_TIME_MS } from "./queries";

export function SubscriptionsPage() {
  const subscriptionsQuery = useQuery({
    queryFn: api.getSubscriptions,
    queryKey: ["subscriptions"],
    retry: false,
    staleTime: READER_STALE_TIME_MS,
  });
  const subscriptions = useMemo(() => subscriptionsQuery.data ?? [], [subscriptionsQuery.data]);
  const { preferences: { feedSort } } = useAppearance();
  const sortedSubscriptions = useMemo(() => sortSubscriptions(subscriptions, feedSort), [subscriptions, feedSort]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        actions={sortedSubscriptions.length
          ? (
              <>
                <Button asChild size="sm" variant="outline">
                  <Link to="/feeds#add">
                    <Plus />
                    Add a feed
                  </Link>
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link to="/feeds">Manage feeds</Link>
                </Button>
              </>
            )
          : null}
        title="Feeds"
      />

      {subscriptionsQuery.error
        ? (
            <LoadError
              error={subscriptionsQuery.error}
              onRetry={() => void subscriptionsQuery.refetch()}
              title={subscriptions.length
                ? "Couldn't refresh your feeds"
                : "Couldn't load your feeds"}
            />
          )
        : null}

      {sortedSubscriptions.length
        ? (
            <Card>
              <CardContent className="p-0">
                <nav aria-label="Subscriptions" className="grid grid-cols-1">
                  {sortedSubscriptions.map((subscription) => {
                    const health = getFeedHealth(subscription);

                    return (
                      <Link
                        key={subscription.id}
                        className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-sm outline-ring -outline-offset-2 transition-colors last:border-b-0 hover:bg-accent/50 focus-visible:outline-2"
                        to={`/feeds/${subscription.feed.id}`}
                      >
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate font-medium text-foreground">{getFeedLabel(subscription)}</span>
                          <span className={cn("truncate text-xs", isFeedFailing(subscription)
                            ? "text-destructive"
                            : "text-muted-foreground")}
                          >
                            {health.detail}
                          </span>
                        </div>
                        {subscription.unreadCount > 0
                          ? (
                              <Badge variant="secondary" className="shrink-0 tabular-nums">
                                {subscription.unreadCount}
                                <span className="sr-only"> unread</span>
                              </Badge>
                            )
                          : null}
                      </Link>
                    );
                  })}
                </nav>
              </CardContent>
            </Card>
          )
        : subscriptionsQuery.isLoading
          ? (
              <LoadingNotice>Loading feeds...</LoadingNotice>
            )
          : subscriptionsQuery.isSuccess
            ? (
                <EmptyState
                  action={(
                    <Button asChild variant="outline">
                      <Link to="/feeds#add">Add a feed</Link>
                    </Button>
                  )}
                  body="Feeds you follow will be listed here."
                  icon={Rss}
                  title="No feeds yet"
                />
              )
            : null}
    </div>
  );
}
