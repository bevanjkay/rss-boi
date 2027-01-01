import type { HackerNewsPage, SubscriptionDto } from "@rss-boi/shared";
import { getHackerNewsPage, getHackerNewsPageUrl } from "@rss-boi/shared/hacker-news";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { api } from "@/lib/api";
import { LoadError } from "./common";
import { getErrorMessage } from "./errors";
import { READER_STALE_TIME_MS } from "./queries";
import { useToast } from "./toast-context";

const PAGES: { description: string; label: string; page: HackerNewsPage }[] = [
  {
    description: "The stories readers have voted up.",
    label: "Front page",
    page: "news",
  },
  {
    description: "Every story as it's posted, about 700 a day.",
    label: "New",
    page: "newest",
  },
  {
    description: "Things people have made and want to share.",
    label: "Show HN",
    page: "show",
  },
];

function HackerNewsToggle({
  description,
  isLoaded,
  label,
  page,
  subscriptions,
}: {
  description: string;
  isLoaded: boolean;
  label: string;
  page: HackerNewsPage;
  /** This page's own, usually one at most. */
  subscriptions: SubscriptionDto[];
}) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  // Shown until the feed list catches up, so the tick follows the click at once.
  const [requested, setRequested] = useState<boolean | null>(null);
  const mutation = useMutation({
    mutationFn: async (isOn: boolean) => {
      if (isOn) {
        await api.createSubscription({
          url: getHackerNewsPageUrl(page),
        });
      }
      else {
        await Promise.all(subscriptions.map(({ id }) => api.deleteSubscription(id)));
      }
    },
    onError: (error, isOn) => {
      showToast(`Couldn't turn ${label} ${isOn ? "on" : "off"}. ${getErrorMessage(error)}`, "error");
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["entries"],
      }),
    ]),
  });

  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        checked={requested ?? subscriptions.length > 0}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        disabled={!isLoaded}
        onChange={(event) => {
          if (requested !== null)
            return;

          setRequested(event.target.checked);
          mutation.mutate(event.target.checked, {
            onSettled: () => setRequested(null),
          });
        }}
        type="checkbox"
      />
      <span className="space-y-1">
        <span className="block font-medium text-foreground">{label}</span>
        <span className="block text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

export function HackerNewsSettingsCard() {
  const subscriptionsQuery = useQuery({
    queryFn: api.getSubscriptions,
    queryKey: ["subscriptions"],
    retry: false,
    staleTime: READER_STALE_TIME_MS,
  });

  return (
    <Card className="sm:col-span-2">
      <CardHeader>
        <h2 className="font-semibold leading-none tracking-tight">Hacker News</h2>
        <CardDescription>Follow a page as a feed, comments included. It stays out of All, Today and Unread unless you edit the feed.</CardDescription>
      </CardHeader>
      <CardContent>
        {subscriptionsQuery.error && !subscriptionsQuery.data
          ? <LoadError error={subscriptionsQuery.error} onRetry={() => void subscriptionsQuery.refetch()} title="Couldn't load your feeds" />
          : (
              <div className="grid gap-4 md:grid-cols-3 md:gap-6">
                {PAGES.map(({ description, label, page }) => (
                  <HackerNewsToggle
                    description={description}
                    isLoaded={!!subscriptionsQuery.data}
                    key={page}
                    label={label}
                    page={page}
                    subscriptions={subscriptionsQuery.data?.filter(({ feed }) => getHackerNewsPage(feed.url) === page) ?? []}
                  />
                ))}
              </div>
            )}
      </CardContent>
    </Card>
  );
}
