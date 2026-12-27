import type { EntryDto, EntryListDto, EntryListItemDto, SubscriptionDto } from "@rss-boi/shared";
import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import type { ArticleTransition } from "./ArticlePanel";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCheck, Inbox, RefreshCw, Rss, Terminal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EntryDetailPanel } from "./ArticlePanel";
import { EmptyState, PageHeader } from "./common";
import { DebugPanel } from "./DebugPanel";
import { isDialogOpen, isEditableTarget } from "./dom";
import { EntryListPanel } from "./EntryList";
import { getErrorMessage, getQueryErrorMessage } from "./errors";
import { getFeedHealth, getFeedLabel } from "./feeds";
import { getTodayRange } from "./format";
import { useIsDesktop, useKeyboardShortcutsEnabled, useOnlineStatus } from "./hooks";
import { READER_STALE_TIME_MS } from "./queries";
import { useToast } from "./toast-context";

const ARTICLE_STALE_TIME_MS = 5 * 60_000;

// Read-state writes share one mutation scope so they reach the API in the
// order the user made them; the optimistic cache patch still applies at once.
const READ_STATE_MUTATION_KEY = ["entry-read-state"];

const READ_STATE_MUTATION_SCOPE = { id: "entry-read-state" };

interface ReadStateTarget {
  feed: { id: string };
  id: string;
  isRead: boolean;
}

function ReaderView({
  canMarkAllRead,
  debugPanel,
  detailError,
  emptyState,
  entries,
  entriesError,
  feedHealth,
  feedLabelsByFeedId,
  feedName,
  hasMoreEntries,
  isDesktop,
  isDetailLoading,
  isEntriesLoading,
  isLoadingMoreEntries,
  isMarkAllArmed,
  isMarkingAllRead,
  mode,
  nextEntry,
  onCloseDetail,
  onLoadMoreEntries,
  onMarkAllRead,
  onNext,
  onPrefetch,
  onPrevious,
  onRefresh,
  onSelect,
  onToggleDebug,
  onToggleRead,
  articleTransition,
  previousEntry,
  refreshLabel,
  selectedEntry,
  selectedId,
  showDebug,
  unreadCount,
}: {
  canMarkAllRead?: boolean;
  debugPanel?: React.ReactNode;
  detailError: string | null;
  emptyState: React.ReactNode;
  entries: EntryListItemDto[];
  entriesError: string | null;
  feedHealth: ReturnType<typeof getFeedHealth> | undefined;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  feedName: string | undefined;
  hasMoreEntries?: boolean | undefined;
  isDesktop: boolean;
  isDetailLoading: boolean;
  isEntriesLoading: boolean;
  isLoadingMoreEntries?: boolean | undefined;
  isMarkAllArmed: boolean;
  isMarkingAllRead: boolean;
  mode: "all" | "today" | "unread";
  nextEntry: EntryListItemDto | null;
  onCloseDetail: () => void;
  onLoadMoreEntries?: (() => void) | undefined;
  onMarkAllRead?: (() => void) | undefined;
  onNext: () => void;
  onPrefetch: (entryId: string) => void;
  onPrevious: () => void;
  onRefresh?: (() => void) | undefined;
  onSelect: (entryId: string) => void;
  onToggleDebug?: (() => void) | undefined;
  onToggleRead: (entry: EntryDto) => void;
  articleTransition: ArticleTransition;
  previousEntry: EntryListItemDto | null;
  refreshLabel?: string | undefined;
  selectedEntry: EntryDto | null;
  selectedId: string | null;
  showDebug?: boolean;
  unreadCount: number;
}) {
  const title = feedName
    ?? (mode === "unread"
      ? "Unread"
      : mode === "today"
        ? "Today"
        : "All entries");
  const description = feedName
    ? feedHealth?.detail
    : mode === "unread"
      ? "Posts you haven't read yet, newest first."
      : mode === "today"
        ? "Everything your feeds published today."
        : "The latest posts from all your feeds.";
  const isMobileDetailOpen = !isDesktop && !!selectedId;
  const lastOpenedEntryIdRef = useRef<string | null>(null);
  const hasActions = !!(onRefresh || onMarkAllRead || onToggleDebug);
  const detailProps = {
    entry: selectedEntry,
    error: detailError,
    feedLabelsByFeedId,
    isLoading: isDetailLoading,
    nextEntry,
    onNext,
    onPrevious,
    onToggleRead,
    previousEntry,
    transition: articleTransition,
  };
  const listPanel = (
    <EntryListPanel
      emptyState={emptyState}
      entries={entries}
      error={entriesError}
      feedLabelsByFeedId={feedLabelsByFeedId}
      hasMore={hasMoreEntries}
      isLoading={isEntriesLoading}
      isLoadingMore={isLoadingMoreEntries}
      onLoadMore={onLoadMoreEntries}
      onPrefetch={onPrefetch}
      onSelect={onSelect}
      selectedId={selectedId}
    />
  );

  // Closing the mobile article unmounts the focused overlay, so hand focus
  // back to the row it was opened from instead of dropping it on <body>.
  useEffect(() => {
    if (isMobileDetailOpen) {
      lastOpenedEntryIdRef.current = selectedId;
      return;
    }

    const entryId = lastOpenedEntryIdRef.current;
    lastOpenedEntryIdRef.current = null;

    if (entryId)
      document.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(entryId)}"]`)?.focus();
  }, [isMobileDetailOpen, selectedId]);

  return (
    <div className="flex flex-col gap-4 sm:gap-5 lg:min-h-[36rem] lg:flex-1">
      {isDesktop || !isMobileDetailOpen
        ? (
            <PageHeader
              actions={hasActions
                ? (
                    <>
                      {feedHealth && feedHealth.label !== "Healthy"
                        ? <Badge variant={feedHealth.variant}>{feedHealth.label}</Badge>
                        : null}
                      {onMarkAllRead
                        ? (
                            <Button
                              disabled={!canMarkAllRead}
                              onClick={onMarkAllRead}
                              size="sm"
                              title="Mark all as read (Shift+A)"
                              variant={isMarkAllArmed ? "default" : "outline"}
                            >
                              <CheckCheck className="h-4 w-4" />
                              {isMarkingAllRead
                                ? "Marking..."
                                : isMarkAllArmed
                                  ? `Mark ${unreadCount} as read?`
                                  : "Mark all as read"}
                            </Button>
                          )
                        : null}
                      {onRefresh
                        ? (
                            <Button onClick={onRefresh} size="sm" variant="outline">
                              <RefreshCw className="h-4 w-4" />
                              {refreshLabel ?? "Refresh now"}
                            </Button>
                          )
                        : null}
                      {onToggleDebug
                        ? (
                            <Button aria-pressed={showDebug} onClick={onToggleDebug} size="sm" variant="ghost">
                              <Terminal className="h-4 w-4" />
                              Diagnostics
                            </Button>
                          )
                        : null}
                    </>
                  )
                : undefined}
              description={description}
              title={title}
            />
          )
        : null}

      {isDesktop
        ? (
            <div className="grid min-h-[28rem] flex-1 grid-cols-[clamp(280px,32%,400px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-4">
              {listPanel}
              <EntryDetailPanel {...detailProps} />
            </div>
          )
        : (
            <div className="relative min-h-[calc(100dvh-13rem)]">
              <div
                className={cn("h-full transition-opacity", isMobileDetailOpen ? "pointer-events-none opacity-0" : "opacity-100")}
                inert={isMobileDetailOpen}
              >
                {listPanel}
              </div>

              {isMobileDetailOpen
                ? (
                    <div className="sheet-enter fixed inset-x-0 bottom-[var(--mobile-nav-height)] top-[var(--mobile-header-height)] z-20">
                      <EntryDetailPanel {...detailProps} isMobile onBack={onCloseDetail} />
                    </div>
                  )
                : null}
            </div>
          )}

      {debugPanel}
    </div>
  );
}

export function FeedRoute({
  feedLabelsByFeedId,
  subscriptions,
  subscriptionsLoaded,
}: {
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  subscriptions: SubscriptionDto[];
  subscriptionsLoaded: boolean;
}) {
  const { feedId } = useParams();
  const subscription = subscriptions.find(item => item.feed.id === feedId);

  if (subscriptionsLoaded && !subscription) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Feed not found" />
        <EmptyState
          action={(
            <Button asChild variant="outline">
              <Link to="/feeds">Go to Feeds</Link>
            </Button>
          )}
          body="This feed isn't in your list. It may have been removed."
          icon={Rss}
          title="Feed not found"
        />
      </div>
    );
  }

  return (
    <ReaderRoute
      feedHealth={subscription
        ? getFeedHealth(subscription)
        : undefined}
      feedId={feedId}
      feedLabelsByFeedId={feedLabelsByFeedId}
      feedName={subscription
        ? getFeedLabel(subscription)
        : undefined}
      mode="all"
      subscription={subscription}
      subscriptionCount={subscriptions.length}
      subscriptionsLoaded={subscriptionsLoaded}
      unreadCount={subscription?.unreadCount ?? 0}
    />
  );
}

function getReaderEmptyState({
  feedName,
  hasNoSubscriptions,
  mode,
}: {
  feedName: string | undefined;
  hasNoSubscriptions: boolean;
  mode: "all" | "today" | "unread";
}) {
  if (hasNoSubscriptions) {
    return (
      <EmptyState
        action={(
          <Button asChild>
            <Link to="/feeds">Add a feed</Link>
          </Button>
        )}
        body="Give the Boi something to read. Follow a blog, newsletter or news site and its posts will show up here."
        showBoi
        title="Add your first feed"
      />
    );
  }

  if (mode === "unread")
    return <EmptyState body="Nothing left to read. The Boi will keep watch and new posts will land here." showBoi title="All caught up" />;

  if (mode === "today")
    return <EmptyState body="Nothing has been published today yet. Check back later." icon={CalendarDays} title="Quiet day so far" />;

  if (feedName)
    return <EmptyState body="New posts will show up here after the next check." icon={Inbox} title="No posts yet" />;

  return <EmptyState body="Your feeds haven't published anything yet. New posts will show up after the next check." icon={Inbox} title="No posts yet" />;
}

export function ReaderRoute({
  feedHealth,
  feedId,
  feedLabelsByFeedId,
  feedName,
  mode,
  subscription,
  subscriptionCount,
  subscriptionsLoaded,
  unreadCount,
}: {
  feedHealth: ReturnType<typeof getFeedHealth> | undefined;
  feedId: string | undefined;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  feedName: string | undefined;
  mode: "all" | "today" | "unread";
  subscription?: SubscriptionDto | undefined;
  subscriptionCount: number;
  subscriptionsLoaded: boolean;
  unreadCount: number;
}) {
  const showToast = useToast();
  const isDesktop = useIsDesktop();
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [debugOpen, setDebugOpen] = useState(false);
  const [isMarkAllArmed, setIsMarkAllArmed] = useState(false);
  const [articleTransition, setArticleTransition] = useState<ArticleTransition>("fade");
  const suppressAutoReadRef = useRef(new Set<string>());
  const lastAutoMarkedRef = useRef<string | null>(null);
  const pendingMarkReadRef = useRef(new Set<string>());
  const selectedEntryRef = useRef<ReadStateTarget | null>(null);
  const selectedId = searchParams.get("entry");
  const isMobileDetailOpen = !isDesktop && !!selectedId;

  useEffect(() => {
    if (!isMobileDetailOpen)
      return;

    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileDetailOpen]);

  const todayRange = useMemo(() => mode === "today"
    ? getTodayRange()
    : undefined, [mode]);
  const entriesQuery = useInfiniteQuery<EntryListDto, Error, InfiniteData<EntryListDto>, QueryKey, string | undefined>({
    getNextPageParam: lastPage => lastPage.nextCursor ?? undefined,
    initialPageParam: undefined,
    queryFn: ({ pageParam }) =>
      api.getEntries({
        ...(feedId
          ? { feedId }
          : {}),
        ...(mode === "unread"
          ? { status: "unread" as const }
          : { status: "all" as const }),
        ...(todayRange ?? {}),
        ...(pageParam
          ? { cursor: pageParam }
          : {}),
      }),
    queryKey: [
      "entries",
      { feedId, mode, ...todayRange },
    ],
    retry: false,
    // Entries only change when the worker polls, so navigating between feeds
    // should reuse the cached list rather than refetch it immediately.
    staleTime: READER_STALE_TIME_MS,
  });
  const entries = useMemo(
    () => entriesQuery.data?.pages.flatMap(page => page.entries) ?? [],
    [entriesQuery.data],
  );
  const selectedListItem = useMemo(
    () => entries.find(entry => entry.id === selectedId) ?? null,
    [entries, selectedId],
  );
  const selectedEntryQuery = useQuery({
    enabled: !!selectedId,
    queryFn: () => api.getEntry(selectedId!),
    queryKey: ["entry", selectedId],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: ARTICLE_STALE_TIME_MS,
  });
  // Bulk actions refetch the list but not cached articles, so the list item
  // is the source of truth for read state whenever it is loaded.
  const selectedListIsRead = selectedListItem?.isRead;
  const selectedEntry = useMemo(() => {
    const article = selectedEntryQuery.data;

    if (!article)
      return null;

    return selectedListIsRead === undefined || selectedListIsRead === article.isRead
      ? article
      : { ...article, isRead: selectedListIsRead };
  }, [selectedEntryQuery.data, selectedListIsRead]);
  const selectedReadState: ReadStateTarget | null = selectedListItem ?? selectedEntry;
  const prefetchEntry = useCallback((entryId: string) => {
    void queryClient.prefetchQuery({
      queryFn: () => api.getEntry(entryId),
      queryKey: ["entry", entryId],
      staleTime: ARTICLE_STALE_TIME_MS,
    });
  }, [queryClient]);
  const debugQuery = useQuery({
    enabled: debugOpen && !!subscription,
    queryFn: () => api.getSubscriptionDebug(subscription!.id),
    queryKey: ["subscription-debug", subscription?.id],
  });
  const invalidateReaderData = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["entries"],
      }),
    ]);
  }, [queryClient]);

  // A read/unread toggle only flips one boolean, so patch the cached pages,
  // the cached article and the sidebar unread count in place. Invalidating
  // ["entries"] or ["subscriptions"] here refetched every loaded page and
  // re-counted every feed on each click, which is what made selecting entries
  // lag.
  const setCachedEntryRead = useCallback((target: ReadStateTarget, isRead: boolean) => {
    if (target.isRead === isRead)
      return;

    queryClient.setQueriesData<InfiniteData<EntryListDto>>(
      {
        queryKey: ["entries"],
      },
      (data) => {
        if (!data)
          return data;

        let changed = false;
        const pages = data.pages.map((page) => {
          if (!page.entries.some(entry => entry.id === target.id && entry.isRead !== isRead))
            return page;

          changed = true;
          return {
            ...page,
            entries: page.entries.map(entry => entry.id === target.id
              ? { ...entry, isRead }
              : entry),
          };
        });

        return changed
          ? { ...data, pages }
          : data;
      },
    );

    queryClient.setQueryData<EntryDto>(["entry", target.id], previous =>
      previous
        ? { ...previous, isRead }
        : previous);

    queryClient.setQueryData<SubscriptionDto[]>(["subscriptions"], previous =>
      previous?.map(subscription => subscription.feed.id === target.feed.id
        ? {
            ...subscription,
            unreadCount: Math.max(0, subscription.unreadCount + (isRead
              ? -1
              : 1)),
          }
        : subscription));
  }, [queryClient]);

  // Optimistic patches are not rolled back write by write: a failed write
  // undoing its own patch would clobber a newer toggle still queued behind
  // it. Instead, note the failure and refetch from the server once the scoped
  // queue has drained, so every cache converges on what actually landed.
  const readStateWriteFailedRef = useRef(false);
  const markReadStateWriteFailed = useCallback(() => {
    readStateWriteFailedRef.current = true;
  }, []);
  const reconcileReadState = useCallback(() => {
    if (!readStateWriteFailedRef.current || queryClient.isMutating({ mutationKey: READ_STATE_MUTATION_KEY }) > 1)
      return;

    readStateWriteFailedRef.current = false;
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["entries"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["entry"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      }),
    ]);
  }, [queryClient]);

  // A background refetch already in flight would land after the patch and
  // overwrite it with pre-mutation state, so cancel those first. Initial
  // loads (no data yet) are left alone: cancelling them would leave the view
  // empty with nothing scheduled to retry.
  const cancelReadStateRefetches = useCallback(() => Promise.all([
    queryClient.cancelQueries({
      queryKey: ["entries"],
      predicate: query => query.state.data !== undefined,
    }),
    queryClient.cancelQueries({
      queryKey: ["subscriptions"],
      predicate: query => query.state.data !== undefined,
    }),
  ]), [queryClient]);

  const toggleReadMutation = useMutation({
    mutationFn: (entry: EntryDto) => entry.isRead
      ? api.markUnread(entry.id)
      : api.markRead(entry.id),
    mutationKey: READ_STATE_MUTATION_KEY,
    onError: markReadStateWriteFailed,
    onMutate: async (entry) => {
      await cancelReadStateRefetches();
      setCachedEntryRead(entry, !entry.isRead);
    },
    onSettled: reconcileReadState,
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const markReadMutation = useMutation({
    mutationFn: (entry: ReadStateTarget) => api.markRead(entry.id),
    mutationKey: READ_STATE_MUTATION_KEY,
    onError: markReadStateWriteFailed,
    onMutate: async (entry: ReadStateTarget) => {
      await cancelReadStateRefetches();
      setCachedEntryRead(entry, true);
    },
    onSettled: reconcileReadState,
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const markRead = markReadMutation.mutate;
  const markAllReadMutation = useMutation({
    mutationFn: () => api.markAllRead(feedId
      ? { feedId }
      : {}),
    mutationKey: READ_STATE_MUTATION_KEY,
    onError: (error) => {
      markReadStateWriteFailed();
      showToast(`Couldn't mark everything as read. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSettled: reconcileReadState,
    onSuccess: async () => {
      showToast(feedId ? "All caught up on this feed." : "All caught up.");
      await invalidateReaderData();
    },
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const markAllRead = markAllReadMutation.mutate;
  const toggleRead = toggleReadMutation.mutate;
  const refreshMutation = useMutation({
    mutationFn: (id: string) => api.refreshSubscription(id),
    onError: (error) => {
      showToast(`Couldn't refresh this feed. ${getErrorMessage(error, "Try again.")}`, "error");
    },
    onSuccess: async () => {
      showToast("Checking for new posts. They'll appear here shortly.");
      await invalidateReaderData();
    },
  });
  const markEntryRead = useCallback((entry: ReadStateTarget) => {
    if (pendingMarkReadRef.current.has(entry.id))
      return;

    pendingMarkReadRef.current.add(entry.id);
    markRead(entry, {
      onSettled: () => {
        pendingMarkReadRef.current.delete(entry.id);
      },
    });
  }, [markRead]);

  useEffect(() => {
    selectedEntryRef.current = selectedReadState;
  }, [selectedReadState]);

  useEffect(() => {
    if (mode === "unread")
      return;

    if (!selectedId)
      return;

    if (selectedId === lastAutoMarkedRef.current)
      return;

    if (suppressAutoReadRef.current.has(selectedId))
      return;

    const entry = selectedReadState;
    if (!entry || entry.isRead)
      return;

    lastAutoMarkedRef.current = selectedId;
    markEntryRead(entry);
  }, [
    markEntryRead,
    mode,
    selectedReadState,
    selectedId,
  ]);

  useEffect(() => {
    if (mode !== "unread")
      return;

    const suppressAutoRead = suppressAutoReadRef.current;

    return () => {
      if (!selectedId)
        return;

      if (suppressAutoRead.has(selectedId)) {
        suppressAutoRead.delete(selectedId);
        return;
      }

      const entry = selectedEntryRef.current;

      if (!entry || entry.isRead)
        return;

      markEntryRead(entry);
    };
  }, [markEntryRead, mode, selectedId]);

  const updateSelectedId = useCallback((entryId: string | null) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);

      if (entryId)
        next.set("entry", entryId);
      else
        next.delete("entry");

      return next;
    });
  }, [setSearchParams]);

  const handleSelect = useCallback((entryId: string) => {
    suppressAutoReadRef.current.delete(entryId);
    lastAutoMarkedRef.current = null;
    updateSelectedId(entryId);
  }, [updateSelectedId]);

  const handleCloseDetail = useCallback(() => {
    updateSelectedId(null);
  }, [updateSelectedId]);

  const handleToggleRead = useCallback((entry: EntryDto) => {
    if (entry.isRead)
      suppressAutoReadRef.current.add(entry.id);
    else
      suppressAutoReadRef.current.delete(entry.id);

    toggleRead(entry);
  }, [toggleRead]);

  // The API marks every unread entry in scope and cannot be undone, so the
  // first press only arms the action and a second press within a few seconds
  // confirms it. Today is excluded because the endpoint has no date scope.
  const canMarkAllRead = mode !== "today" && unreadCount > 0 && !markAllReadMutation.isPending;
  const handleMarkAllRead = useCallback(() => {
    if (!canMarkAllRead)
      return;

    if (!isMarkAllArmed) {
      setIsMarkAllArmed(true);
      return;
    }

    setIsMarkAllArmed(false);

    if (mode === "unread" && selectedId) {
      suppressAutoReadRef.current.add(selectedId);
      updateSelectedId(null);
    }

    markAllRead();
  }, [
    canMarkAllRead,
    isMarkAllArmed,
    markAllRead,
    mode,
    selectedId,
    updateSelectedId,
  ]);

  useEffect(() => {
    if (!isMarkAllArmed)
      return;

    const timeout = window.setTimeout(setIsMarkAllArmed, 4000, false);
    return () => window.clearTimeout(timeout);
  }, [isMarkAllArmed]);

  const selectedIndex = useMemo(
    () => selectedId
      ? entries.findIndex(entry => entry.id === selectedId)
      : -1,
    [entries, selectedId],
  );
  const previousEntry = selectedIndex > 0
    ? entries[selectedIndex - 1] ?? null
    : null;
  const nextEntry = selectedId
    ? (selectedIndex >= 0
        ? entries[selectedIndex + 1] ?? null
        : null)
    : entries[0] ?? null;
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = entriesQuery;

  useEffect(() => {
    if (selectedIndex >= 0 && selectedIndex >= entries.length - 3 && hasNextPage && !isFetchingNextPage)
      void fetchNextPage();
  }, [
    entries.length,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    selectedIndex,
  ]);

  useEffect(() => {
    if (nextEntry && selectedId)
      prefetchEntry(nextEntry.id);
  }, [nextEntry, prefetchEntry, selectedId]);

  const handleLoadMoreEntries = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);

  const handleNext = useCallback(() => {
    if (!nextEntry)
      return;

    setArticleTransition("next");
    handleSelect(nextEntry.id);
  }, [handleSelect, nextEntry]);

  const handlePrevious = useCallback(() => {
    if (!previousEntry)
      return;

    setArticleTransition("previous");
    handleSelect(previousEntry.id);
  }, [handleSelect, previousEntry]);

  const handleListSelect = useCallback((entryId: string) => {
    setArticleTransition("fade");
    handleSelect(entryId);
  }, [handleSelect]);

  const shortcutsEnabled = useKeyboardShortcutsEnabled();
  const handleKeyDownRef = useRef<(event: KeyboardEvent) => void>(() => {});

  // The latest handler lives in a ref so the window listener is attached
  // once, not torn down and re-added on every reader render.
  useEffect(() => {
    handleKeyDownRef.current = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
        return;

      if (isEditableTarget(event.target) || isDialogOpen())
        return;

      if (!shortcutsEnabled && event.key !== "Escape")
        return;

      switch (event.key) {
        case "j":
          handleNext();
          break;
        case "k":
          handlePrevious();
          break;
        case "m":
          if (!selectedEntry)
            return;
          handleToggleRead(selectedEntry);
          break;
        case "o":
          if (!selectedEntry?.url)
            return;
          window.open(selectedEntry.url, "_blank", "noopener,noreferrer");
          break;
        case "A":
          handleMarkAllRead();
          break;
        case "Escape":
          if (!selectedId)
            return;
          handleCloseDetail();
          break;
        default:
          return;
      }

      event.preventDefault();
    };
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => handleKeyDownRef.current(event);

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const entriesError = entriesQuery.error && !entries.length
    ? getQueryErrorMessage(entriesQuery.error, isOnline)
    : null;
  const detailError = selectedId && selectedEntryQuery.error
    ? getQueryErrorMessage(selectedEntryQuery.error, isOnline)
    : null;

  return (
    <ReaderView
      canMarkAllRead={canMarkAllRead}
      detailError={detailError}
      debugPanel={debugOpen
        ? (
            <DebugPanel
              debug={debugQuery.data}
              error={debugQuery.error instanceof Error
                ? debugQuery.error.message
                : null}
              isLoading={debugQuery.isLoading}
            />
          )
        : undefined}
      emptyState={getReaderEmptyState({
        feedName,
        hasNoSubscriptions: subscriptionsLoaded && subscriptionCount === 0,
        mode,
      })}
      entries={entries}
      entriesError={entriesError}
      feedHealth={feedHealth}
      feedLabelsByFeedId={feedLabelsByFeedId}
      feedName={feedName}
      hasMoreEntries={hasNextPage}
      isDesktop={isDesktop}
      isDetailLoading={!!selectedId && !selectedEntry && selectedEntryQuery.isLoading}
      isEntriesLoading={entriesQuery.isLoading}
      isLoadingMoreEntries={isFetchingNextPage}
      isMarkAllArmed={isMarkAllArmed}
      isMarkingAllRead={markAllReadMutation.isPending}
      mode={mode}
      nextEntry={nextEntry}
      onCloseDetail={handleCloseDetail}
      onLoadMoreEntries={handleLoadMoreEntries}
      onMarkAllRead={mode === "today"
        ? undefined
        : handleMarkAllRead}
      onNext={handleNext}
      onPrefetch={prefetchEntry}
      onPrevious={handlePrevious}
      onRefresh={subscription
        ? () => refreshMutation.mutate(subscription.id)
        : undefined}
      onSelect={handleListSelect}
      onToggleDebug={subscription
        ? () => setDebugOpen(value => !value)
        : undefined}
      onToggleRead={handleToggleRead}
      articleTransition={articleTransition}
      previousEntry={previousEntry}
      refreshLabel={refreshMutation.isPending ? "Checking..." : "Refresh now"}
      selectedEntry={selectedEntry}
      selectedId={selectedId}
      showDebug={debugOpen}
      unreadCount={unreadCount}
    />
  );
}
