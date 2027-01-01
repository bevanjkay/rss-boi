import type { SubscriptionDto, SubscriptionTransferDto } from "@rss-boi/shared";
import { getHackerNewsPage } from "@rss-boi/shared/hacker-news";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Clock, Download, RefreshCw, Rss, Search, Upload } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { NavLink, useLocation, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EmptyState, FormError, LoadError, LoadingNotice, PageHeader } from "./common";
import { ConfirmDialog } from "./ConfirmDialog";
import { downloadBlob } from "./dom";
import { getErrorMessage } from "./errors";
import { normalizeAddress } from "./feed-errors";
import { getFeedHealth, getFeedLabel, isFeedFailing, sortSubscriptions } from "./feeds";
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
  const addressRef = useRef<HTMLInputElement | null>(null);
  const { hash } = useLocation();
  const [address, setAddress] = useState(subscription?.feed.url ?? "");
  const [hasInvalidAddress, setHasInvalidAddress] = useState(false);
  const [displayName, setDisplayName] = useState(subscription?.displayName ?? "");
  const [chosenIncludeInAggregateViews, setIncludeInAggregateViews] = useState(subscription?.includeInAggregateViews ?? null);
  // Hacker News alone would bury everything else, so it starts on its own page.
  const includeInAggregateViews = chosenIncludeInAggregateViews ?? !getHackerNewsPage(normalizeAddress(address) ?? "");
  const [overridePollMinutes, setOverridePollMinutes] = useState<number | "">(subscription?.overridePollMinutes ?? "");
  const [overrideFetchTimeoutSeconds, setOverrideFetchTimeoutSeconds] = useState<number | "">(subscription?.overrideFetchTimeoutSeconds ?? "");
  const hasAdvancedOverrides = !!subscription
    && (!subscription.includeInAggregateViews || subscription.overridePollMinutes !== null || subscription.overrideFetchTimeoutSeconds !== null);

  const mutation = useMutation({
    mutationFn: (url: string) => {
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
        setAddress("");
        setDisplayName("");
        setIncludeInAggregateViews(null);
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

  // Links elsewhere in the app lead straight to the form with `/feeds#add`.
  useEffect(() => {
    if (!subscription && hash === "#add")
      addressRef.current?.focus();
  }, [hash, subscription]);

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const url = normalizeAddress(address);
        setHasInvalidAddress(!url);

        if (url)
          mutation.mutate(url);
        else
          addressRef.current?.focus();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-2">
          <Label htmlFor={`${id}-url`}>{subscription ? "Feed address" : "Website or feed address"}</Label>
          <Input
            aria-describedby={`${id}-url-hint`}
            aria-invalid={hasInvalidAddress}
            autoCapitalize="none"
            autoFocus={!!subscription}
            id={`${id}-url`}
            inputMode="url"
            onChange={(event) => {
              setAddress(event.target.value);
              setHasInvalidAddress(false);
            }}
            placeholder="example.com"
            ref={addressRef}
            required
            spellCheck={false}
            value={address}
          />
          <p className={cn("text-xs", hasInvalidAddress ? "text-destructive" : "text-muted-foreground")} id={`${id}-url-hint`} role={hasInvalidAddress ? "alert" : undefined}>
            {hasInvalidAddress
              ? "That isn't a web address. Try something like example.com."
              : "Paste a site's address and RSS Boi will look for its feed."}
          </p>
        </div>
        <div className="grid content-start gap-2">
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
        <summary className="-my-1 w-fit cursor-pointer select-none rounded-md py-1 text-sm touch:-my-3 touch:py-3 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Advanced options
        </summary>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-interval`}>Check every (minutes)</Label>
              <Input
                id={`${id}-interval`}
                inputMode="numeric"
                max={1440}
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
            ? (subscription ? "Saving..." : "Looking for the feed...")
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

export default function FeedsPage() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const subscriptionsQuery = useQuery({
    queryFn: api.getSubscriptions,
    queryKey: ["subscriptions"],
    retry: false,
    staleTime: READER_STALE_TIME_MS,
  });
  const subscriptions = useMemo(() => subscriptionsQuery.data ?? [], [subscriptionsQuery.data]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const editingId = searchParams.get("edit");
  const lastEditedIdRef = useRef<string | null>(null);
  const [removing, setRemoving] = useState<SubscriptionDto | null>(null);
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

  const setEditingId = useCallback((subscriptionId: string | null) => {
    setSearchParams(subscriptionId
      ? { edit: subscriptionId }
      : {}, { replace: true });
  }, [setSearchParams]);

  // The form replaces the row it was opened from, so hand focus back to that
  // row's button when it closes.
  useEffect(() => {
    if (editingId) {
      lastEditedIdRef.current = editingId;
      return;
    }

    if (lastEditedIdRef.current)
      listRef.current?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(lastEditedIdRef.current)}"]`)?.focus();

    lastEditedIdRef.current = null;
  }, [editingId]);

  const deleteMutation = useMutation({
    mutationFn: (subscription: SubscriptionDto) => api.deleteSubscription(subscription.id),
    onError: (error, subscription) => {
      showToast(`Couldn't remove ${getFeedLabel(subscription)}. ${getErrorMessage(error)}`, "error");
    },
    onSuccess: async (_, subscription) => {
      showToast(`Removed ${getFeedLabel(subscription)}.`);
      listRef.current?.focus();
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
      showToast(`Couldn't refresh ${getFeedLabel(subscription)}. ${getErrorMessage(error)}`, "error");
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
      showToast(`Couldn't export your feeds. ${getErrorMessage(error)}`, "error");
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
      showToast(`Couldn't import feeds. ${getErrorMessage(error)}`, "error");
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
      showToast("That file isn't an RSS Boi feed export. Choose a .json file exported from this page.", "error");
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
        title="Manage feeds"
      />

      {subscriptionsQuery.error && subscriptions.length
        ? <LoadError error={subscriptionsQuery.error} onRetry={() => void subscriptionsQuery.refetch()} title="Couldn't refresh your feeds" />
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
          <div className="grid grid-cols-1 outline-none" ref={listRef} tabIndex={-1}>
            {subscriptions.length
              ? (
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
                        ? `Failing only (${failingCount})`
                        : "Failing only"}
                    </Button>
                  </div>
                )
              : null}

            {subscriptionsQuery.error && !subscriptions.length
              ? (
                  <div className="p-4">
                    <LoadError error={subscriptionsQuery.error} onRetry={() => void subscriptionsQuery.refetch()} title="Couldn't load your feeds" />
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
                              className="min-w-0 truncate rounded-md font-medium text-foreground outline-ring transition-colors hover:text-primary-text focus-visible:outline-2 touch:-my-2.5 touch:py-2.5"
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
                            aria-label={`Edit ${getFeedLabel(subscription)}`}
                            data-edit={subscription.id}
                            onClick={() => setEditingId(subscription.id)}
                            size="sm"
                            variant="outline"
                          >
                            Edit
                          </Button>
                          <Button
                            aria-label={`Refresh ${getFeedLabel(subscription)}`}
                            disabled={isRefreshing}
                            onClick={() => refreshMutation.mutate(subscription)}
                            size="sm"
                            variant="ghost"
                          >
                            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin motion-reduce:animate-none")} />
                            Refresh
                          </Button>
                          <Button
                            aria-label={`Remove ${getFeedLabel(subscription)}`}
                            className="text-destructive hover:text-destructive"
                            disabled={deleteMutation.isPending && deleteMutation.variables?.id === subscription.id}
                            onClick={() => setRemoving(subscription)}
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
                          ? "Nothing failing"
                          : "No matching feeds"}
                      />
                    )
                  : subscriptionsQuery.isLoading
                    ? (
                        <LoadingNotice>Loading feeds...</LoadingNotice>
                      )
                    : (
                        <EmptyState
                          body="Add a site you like above, and its posts will start landing here."
                          icon={Rss}
                          title="No feeds yet"
                        />
                      )}
          </div>
        </CardContent>
      </Card>

      {removing
        ? (
            <ConfirmDialog
              body="Its posts will leave your lists, and the name and settings you gave it will be forgotten. Other people on this server keep theirs."
              confirmLabel="Remove feed"
              onCancel={() => setRemoving(null)}
              onConfirm={() => {
                deleteMutation.mutate(removing);
                setRemoving(null);
              }}
              title={`Remove ${getFeedLabel(removing)}?`}
            />
          )
        : null}
    </div>
  );
}
