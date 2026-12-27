import type { SubscriptionDto, SubscriptionTransferDto } from "@rss-boi/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Clock, Download, RefreshCw, Rss, Search, Upload, WifiOff } from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EmptyState, FormError, PageHeader, StatusNotice } from "./common";
import { downloadBlob } from "./dom";
import { getErrorMessage, getQueryErrorMessage } from "./errors";
import { getFeedHealth, getFeedLabel, isFeedFailing, sortSubscriptions } from "./feeds";
import { useOnlineStatus } from "./hooks";
import { READER_STALE_TIME_MS } from "./queries";
import { useToast } from "./toast-context";

function SubscriptionForm({
  onCancel,
  onSaved,
  subscription,
}: {
  onCancel?: () => void;
  onSaved?: () => void;
  subscription?: SubscriptionDto;
}) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const id = useId();
  const [url, setUrl] = useState(subscription?.feed.url ?? "");
  const [displayName, setDisplayName] = useState(subscription?.displayName ?? "");
  const [includeInAggregateViews, setIncludeInAggregateViews] = useState(subscription?.includeInAggregateViews ?? true);
  const [overridePollMinutes, setOverridePollMinutes] = useState<number | "">(subscription?.overridePollMinutes ?? "");
  const [overrideFetchTimeoutSeconds, setOverrideFetchTimeoutSeconds] = useState<number | "">(subscription?.overrideFetchTimeoutSeconds ?? "");
  const hasAdvancedOverrides = !!subscription
    && (!subscription.includeInAggregateViews || subscription.overridePollMinutes !== null || subscription.overrideFetchTimeoutSeconds !== null);

  const mutation = useMutation({
    mutationFn: () => {
      const input = {
        displayName: displayName || null,
        includeInAggregateViews,
        overrideFetchTimeoutSeconds: overrideFetchTimeoutSeconds === ""
          ? null
          : overrideFetchTimeoutSeconds,
        overridePollMinutes: overridePollMinutes === ""
          ? null
          : overridePollMinutes,
        url,
      };

      return subscription
        ? api.updateSubscription(subscription.id, input)
        : api.createSubscription(input);
    },
    onSuccess: async (saved) => {
      if (!subscription) {
        setUrl("");
        setDisplayName("");
        setIncludeInAggregateViews(true);
        setOverridePollMinutes("");
        setOverrideFetchTimeoutSeconds("");
      }
      showToast(subscription
        ? `Saved changes to ${getFeedLabel(saved)}.`
        : `Added ${getFeedLabel(saved)}. New posts will appear once it's checked.`);
      onSaved?.();
      await queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["entries"],
      });
    },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-url`}>Feed URL</Label>
          <Input
            id={`${id}-url`}
            inputMode="url"
            onChange={event => setUrl(event.target.value)}
            placeholder="https://example.com/feed.xml"
            required
            value={url}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-name`}>Name (optional)</Label>
          <Input
            id={`${id}-name`}
            onChange={event => setDisplayName(event.target.value)}
            placeholder="Uses the feed's own title"
            value={displayName}
          />
        </div>
      </div>
      <details className="group" open={hasAdvancedOverrides || undefined}>
        <summary className="w-fit cursor-pointer select-none rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Advanced options
        </summary>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-interval`}>Check every (minutes)</Label>
              <Input
                id={`${id}-interval`}
                inputMode="numeric"
                min={5}
                onChange={event => setOverridePollMinutes(event.target.value
                  ? Number(event.target.value)
                  : "")}
                placeholder="Use the default"
                type="number"
                value={overridePollMinutes}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-timeout`}>Give up after (seconds)</Label>
              <Input
                id={`${id}-timeout`}
                inputMode="numeric"
                max={60}
                min={5}
                onChange={event => setOverrideFetchTimeoutSeconds(event.target.value
                  ? Number(event.target.value)
                  : "")}
                placeholder="Default (15)"
                type="number"
                value={overrideFetchTimeoutSeconds}
              />
            </div>
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-border px-3 py-3 text-sm">
            <input
              checked={includeInAggregateViews}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              onChange={event => setIncludeInAggregateViews(event.target.checked)}
              type="checkbox"
            />
            <span className="space-y-1">
              <span className="block font-medium text-foreground">Show in All, Today and Unread</span>
              <span className="block text-muted-foreground">
                Turn this off to read this feed only from its own page.
              </span>
            </span>
          </label>
        </div>
      </details>
      <FormError error={mutation.error} />
      <div className="flex gap-2">
        <Button disabled={mutation.isPending} type="submit">
          {mutation.isPending
            ? (subscription ? "Saving..." : "Adding...")
            : (subscription ? "Save changes" : "Add feed")}
        </Button>
        {onCancel
          ? (
              <Button
                onClick={onCancel}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            )
          : null}
      </div>
    </form>
  );
}

export function FeedsPage() {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const showToast = useToast();
  const subscriptionsQuery = useQuery({
    queryFn: api.getSubscriptions,
    queryKey: ["subscriptions"],
    retry: false,
    staleTime: READER_STALE_TIME_MS,
  });
  const subscriptions = useMemo(() => subscriptionsQuery.data ?? [], [subscriptionsQuery.data]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showFailingOnly, setShowFailingOnly] = useState(false);

  const sortedSubscriptions = useMemo(() => sortSubscriptions(subscriptions), [subscriptions]);
  const failingCount = useMemo(
    () => subscriptions.filter(isFeedFailing).length,
    [subscriptions],
  );
  const visibleSubscriptions = useMemo(() => {
    const query = search.trim().toLowerCase();

    return sortedSubscriptions.filter((subscription) => {
      if (showFailingOnly && !isFeedFailing(subscription))
        return false;

      if (!query)
        return true;

      return [
        getFeedLabel(subscription),
        subscription.feed.title,
        subscription.feed.url,
      ]
        .some(value => value?.toLowerCase().includes(query));
    });
  }, [search, showFailingOnly, sortedSubscriptions]);

  const deleteMutation = useMutation({
    mutationFn: (subscription: SubscriptionDto) => api.deleteSubscription(subscription.id),
    onError: (error, subscription) => {
      showToast(`Couldn't remove ${getFeedLabel(subscription)}. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSuccess: async (_, subscription) => {
      showToast(`Removed ${getFeedLabel(subscription)}.`);
      await queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["entries"],
      });
    },
  });

  const refreshMutation = useMutation({
    mutationFn: (subscription: SubscriptionDto) => api.refreshSubscription(subscription.id),
    onError: (error, subscription) => {
      showToast(`Couldn't refresh ${getFeedLabel(subscription)}. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSuccess: async (_, subscription) => {
      showToast(`Checking ${getFeedLabel(subscription)} for new posts.`);
      await queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["entries"],
      });
    },
  });
  const exportMutation = useMutation({
    mutationFn: api.exportSubscriptions,
    onError: (error) => {
      showToast(`Couldn't export your feeds. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSuccess: (payload) => {
      const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
      const timestamp = new Date().toISOString().slice(0, 10);

      downloadBlob(blob, `rss-boi-feeds-${timestamp}.json`);
      showToast(`Exported ${payload.subscriptions.length} feed${payload.subscriptions.length === 1
        ? ""
        : "s"}.`);
    },
  });
  const importMutation = useMutation({
    mutationFn: (payload: SubscriptionTransferDto) => api.importSubscriptions(payload),
    onError: (error) => {
      showToast(`Couldn't import feeds. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSuccess: async (result) => {
      showToast(`Imported feeds: ${result.created} added, ${result.updated} updated.`);
      await queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["entries"],
      });
    },
  });

  const handleImportFile = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file)
      return;

    try {
      const text = await file.text();
      // Zod is only needed here, so keep it out of the main bundle.
      const { subscriptionTransferSchema } = await import("@rss-boi/shared");
      const payload = subscriptionTransferSchema.parse(JSON.parse(text));
      importMutation.mutate(payload);
    }
    catch {
      showToast("That file isn't an RSS Boi feed export. Choose a .json file exported from the Feeds page.", "error");
    }
  }, [importMutation, showToast]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        actions={(
          <>
            <input
              accept="application/json"
              className="hidden"
              onChange={handleImportFile}
              ref={importInputRef}
              type="file"
            />
            <Button
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
              size="sm"
              variant="outline"
            >
              <Download className="h-4 w-4" />
              {exportMutation.isPending ? "Exporting..." : "Export feeds"}
            </Button>
            <Button
              disabled={importMutation.isPending}
              onClick={() => importInputRef.current?.click()}
              size="sm"
              variant="outline"
            >
              <Upload className="h-4 w-4" />
              {importMutation.isPending ? "Importing..." : "Import feeds"}
            </Button>
          </>
        )}
        description="Add and manage the feeds you follow. Your list and read state are private to your account."
        title="Feeds"
      />

      {subscriptionsQuery.error && subscriptions.length
        ? (
            <StatusNotice
              body={getQueryErrorMessage(subscriptionsQuery.error, isOnline)}
              icon={WifiOff}
              title="Couldn't refresh your feeds"
            />
          )
        : null}

      <Card>
        <CardHeader className="pb-4">
          <h2 className="font-semibold leading-none tracking-tight">Add a feed</h2>
        </CardHeader>
        <CardContent>
          <SubscriptionForm />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="grid grid-cols-1">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search feeds"
                  className="pl-9"
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search feeds"
                  type="search"
                  value={search}
                />
              </div>
              <Button
                aria-pressed={showFailingOnly}
                onClick={() => setShowFailingOnly(current => !current)}
                size="sm"
                variant={showFailingOnly ? "default" : "outline"}
              >
                <AlertCircle className="h-3.5 w-3.5" />
                {failingCount > 0
                  ? `Errors only (${failingCount})`
                  : "Errors only"}
              </Button>
            </div>

            {subscriptionsQuery.error && !subscriptions.length
              ? (
                  <div className="p-4">
                    <StatusNotice
                      body={getQueryErrorMessage(subscriptionsQuery.error, isOnline)}
                      icon={WifiOff}
                      title="Your feeds are unavailable right now"
                    />
                  </div>
                )
              : visibleSubscriptions.length
                ? visibleSubscriptions.map((subscription) => {
                    if (editingId === subscription.id) {
                      return (
                        <div className="border-b border-border px-4 py-4 last:border-b-0" key={subscription.id}>
                          <SubscriptionForm
                            onCancel={() => setEditingId(null)}
                            onSaved={() => setEditingId(null)}
                            subscription={subscription}
                          />
                        </div>
                      );
                    }

                    const health = getFeedHealth(subscription);
                    const isRefreshing = refreshMutation.isPending && refreshMutation.variables?.id === subscription.id;

                    return (
                      <div
                        className="grid grid-cols-1 items-center gap-3 border-b border-border px-4 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-6"
                        key={subscription.id}
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <NavLink
                              className="min-w-0 truncate font-medium text-foreground transition-colors hover:text-primary-text"
                              to={`/feeds/${subscription.feed.id}`}
                            >
                              {getFeedLabel(subscription)}
                            </NavLink>
                            {subscription.unreadCount > 0
                              ? (
                                  <Badge variant="secondary" className="shrink-0 tabular-nums">
                                    {subscription.unreadCount}
                                    <span className="sr-only"> unread</span>
                                  </Badge>
                                )
                              : null}
                          </div>
                          <span className="truncate text-xs text-muted-foreground">{subscription.feed.url}</span>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {health.label === "Healthy"
                              ? null
                              : <Badge variant={health.variant}>{health.label}</Badge>}
                            {subscription.includeInAggregateViews
                              ? null
                              : <Badge variant="outline">Own page only</Badge>}
                            <span className={cn("min-w-0 break-words", health.label === "Failing" && "text-destructive")}>
                              {health.detail}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground" title="How often this feed is checked">
                          <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                          <span className="sr-only">Checked every </span>
                          {subscription.effectivePollMinutes}
                          {" "}
                          min
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            onClick={() => setEditingId(subscription.id)}
                            size="sm"
                            variant="outline"
                          >
                            Edit
                          </Button>
                          <Button
                            disabled={isRefreshing}
                            onClick={() => refreshMutation.mutate(subscription)}
                            size="sm"
                            variant="ghost"
                          >
                            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin motion-reduce:animate-none")} />
                            Refresh
                          </Button>
                          <Button
                            className="text-destructive hover:text-destructive"
                            disabled={deleteMutation.isPending && deleteMutation.variables?.id === subscription.id}
                            onClick={() => {
                              // eslint-disable-next-line no-alert
                              if (window.confirm(`Remove ${getFeedLabel(subscription)} from your feeds?`))
                                deleteMutation.mutate(subscription);
                            }}
                            size="sm"
                            variant="ghost"
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                    );
                  })
                : subscriptions.length
                  ? (
                      <EmptyState
                        body={showFailingOnly && !search.trim()
                          ? "All your feeds are working."
                          : "Try a different search, or clear the filters."}
                        icon={Search}
                        title={showFailingOnly && !search.trim()
                          ? "No errors"
                          : "No matching feeds"}
                      />
                    )
                  : subscriptionsQuery.isLoading
                    ? (
                        <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                          <RefreshCw className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                          Loading feeds...
                        </div>
                      )
                    : (
                        <EmptyState
                          body="Paste a feed URL above to start collecting posts."
                          icon={Rss}
                          title="No feeds yet"
                        />
                      )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
