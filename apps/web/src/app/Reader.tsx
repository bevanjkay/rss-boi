import type { EntryDto, EntryListDto, EntryListItemDto, SubscriptionDto } from "@rss-boi/shared";
import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import type { ArticleEnd, ArticleTransition } from "./ArticlePanel";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, CalendarDays, CheckCheck, Inbox, Pencil, RefreshCw, Rss, Terminal } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ArticlePanel } from "./ArticlePanel";
import { EmptyState, PageHeader } from "./common";
import { DebugPanel } from "./DebugPanel";
import { isDialogOpen, isEditableTarget } from "./dom";
import { isPositionLoaded, toListItem, withEntry } from "./entries";
import { EntryListPanel } from "./EntryList";
import { getErrorMessage } from "./errors";
import { getFeedHealth, getFeedLabel } from "./feeds";
import { getTodayRange } from "./format";
import { useIsDesktop, useKeyboardShortcutsEnabled } from "./hooks";
import { READER_STALE_TIME_MS } from "./queries";
import { useToast } from "./toast-context";

const ARTICLE_STALE_TIME_MS = 5 * 60_000;

// Read-state writes share one mutation scope so they reach the API in the
// order the user made them; the optimistic cache patch still applies at once.
const READ_STATE_MUTATION_KEY = ["entry-read-state"];

const READ_STATE_MUTATION_SCOPE = { id: "entry-read-state" };

// How far to page through the list for an article opened by link.
const MAX_CATCH_UP_PAGES = 8;

const MARK_ALL_CONFIRM_MS = 6000;

interface ReaderLocationState {
  openedFromList: boolean;
}

interface ReadStateTarget {
  feed: { id: string };
  id: string;
  isRead: boolean;
}

type ReaderMode = "all" | "today" | "unread";

const VIEW_TITLES: Record<ReaderMode, string> = {
  all: "All posts",
  today: "Today",
  unread: "Unread",
};

const VIEW_DESCRIPTIONS: Record<ReaderMode, string> = {
  all: "The latest posts from all your feeds.",
  today: "Everything your feeds published today.",
  unread: "Posts you haven't read yet, newest first.",
};

/** Which article is open, its neighbours, and what follows it. */
interface OpenArticle {
  end: ArticleEnd;
  entry: EntryDto | null;
  error: unknown;
  id: string | null;
  next: EntryListItemDto | null;
  preview: EntryListItemDto | null;
  previous: EntryListItemDto | null;
  transition: ArticleTransition;
}

function ReaderView({
  article,
  diagnostics,
  emptyState,
  entries,
  entriesError,
  feedHealth,
  feedLabelsByFeedId,
  feedName,
  hasMoreEntries,
  isCaughtUp,
  isDesktop,
  isEntriesLoading,
  isLoadingMoreEntries,
  isMarkAllArmed,
  markAll,
  mode,
  onCloseArticle,
  onLoadMoreEntries,
  onNext,
  onPrefetch,
  onPrevious,
  onRetryArticle,
  onRetryEntries,
  onSelect,
  onToggleRead,
  subscriptionActions,
}: {
  article: OpenArticle;
  diagnostics: React.ReactNode;
  emptyState: React.ReactNode;
  entries: EntryListItemDto[];
  entriesError: unknown;
  feedHealth: ReturnType<typeof getFeedHealth> | undefined;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  feedName: string | undefined;
  hasMoreEntries: boolean;
  isCaughtUp: boolean;
  isDesktop: boolean;
  isEntriesLoading: boolean;
  isLoadingMoreEntries: boolean;
  isMarkAllArmed: boolean;
  markAll: { isDisabled: boolean; label: string; onPress: () => void };
  mode: ReaderMode;
  onCloseArticle: () => void;
  onLoadMoreEntries: () => void;
  onNext: () => void;
  onPrefetch: (entryId: string) => void;
  onPrevious: () => void;
  onRetryArticle: () => void;
  onRetryEntries: () => void;
  onSelect: (entryId: string) => void;
  onToggleRead: (entry: EntryDto) => void;
  subscriptionActions: React.ReactNode;
}) {
  const shortcutsEnabled = useKeyboardShortcutsEnabled();
  const isMobileArticleOpen = !isDesktop && !!article.id;
  const lastOpenedEntryIdRef = useRef<string | null>(null);
  const caughtUp = <EmptyState body="Nothing left to read. The Boi will keep watch and new posts will land here." showBoi title="All caught up" />;
  const listPanel = (
    <EntryListPanel
      emptyState={emptyState}
      entries={entries}
      error={entriesError}
      feedLabelsByFeedId={feedLabelsByFeedId}
      hasMore={hasMoreEntries}
      isLoading={isEntriesLoading}
      isLoadingMore={isLoadingMoreEntries}
      notice={isCaughtUp && !isDesktop
        ? caughtUp
        : null}
      onLoadMore={onLoadMoreEntries}
      onPrefetch={onPrefetch}
      onRetry={onRetryEntries}
      onSelect={onSelect}
      selectedId={article.id}
      showDays={mode !== "today" && !feedName}
      showFeeds={!feedName}
    />
  );
  const articlePanel = (
    <ArticlePanel
      articleId={article.id}
      emptyState={isEntriesLoading
        ? null
        : isCaughtUp
          ? caughtUp
          : (
              <EmptyState
                body={shortcutsEnabled
                  ? "Pick a post from the list, or press j to start reading."
                  : "Pick a post from the list to start reading."}
                icon={BookOpen}
                title="Nothing open yet"
              />
            )}
      end={article.end}
      entry={article.entry}
      error={article.error}
      feedLabelsByFeedId={feedLabelsByFeedId}
      isMobile={!isDesktop}
      nextEntry={article.next}
      onBack={onCloseArticle}
      onNext={onNext}
      onPrevious={onPrevious}
      onRetry={onRetryArticle}
      onToggleRead={onToggleRead}
      preview={article.preview}
      previousEntry={article.previous}
      transition={article.transition}
    />
  );
  // With nothing to pick from, the list's message has the page to itself.
  const isListOnly = !article.id && !entries.length && !isEntriesLoading;

  // Closing an article removes whatever had focus in it, so hand focus back to
  // the row it was opened from instead of dropping it on <body>.
  useEffect(() => {
    if (article.id) {
      lastOpenedEntryIdRef.current = article.id;
      return;
    }

    const entryId = lastOpenedEntryIdRef.current;
    lastOpenedEntryIdRef.current = null;

    if (entryId)
      document.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(entryId)}"]`)?.focus();
  }, [article.id]);

  return (
    <div className="flex flex-col gap-4 sm:gap-5 lg:min-h-[36rem] lg:flex-1">
      <p className="sr-only" role="status">
        {isMarkAllArmed
          ? `${markAll.label} Press again to confirm, or Escape to cancel.`
          : ""}
      </p>

      <div className="contents" inert={isMobileArticleOpen}>
        <PageHeader
          actions={subscriptionActions}
          badge={feedHealth && feedHealth.label !== "Healthy"
            ? <Badge variant={feedHealth.variant}>{feedHealth.label}</Badge>
            : null}
          description={feedName
            ? feedHealth?.detail
            : isDesktop
              ? VIEW_DESCRIPTIONS[mode]
              : null}
          mainAction={isListOnly
            ? null
            : (
                <Button
                  aria-label={markAll.label}
                  className={isMarkAllArmed ? undefined : "max-md:px-3.5"}
                  disabled={markAll.isDisabled}
                  onClick={markAll.onPress}
                  size="sm"
                  title="Mark all as read (Shift+A)"
                  variant={isMarkAllArmed
                    ? "default"
                    : isDesktop
                      ? "outline"
                      : "ghost"}
                >
                  <CheckCheck />
                  <span className={isMarkAllArmed ? undefined : "max-md:sr-only"}>{markAll.label}</span>
                </Button>
              )}
          title={feedName ?? VIEW_TITLES[mode]}
        />

        {diagnostics}
      </div>

      {isDesktop
        ? (
            <div
              className={cn(
                "grid min-h-[28rem] flex-1 grid-rows-[minmax(0,1fr)] gap-4",
                isListOnly
                  ? "grid-cols-1"
                  : "grid-cols-[clamp(280px,32%,400px)_minmax(0,1fr)]",
              )}
            >
              {listPanel}
              {isListOnly ? null : articlePanel}
            </div>
          )
        : (
            <>
              <div className="min-h-[calc(100dvh-13rem)]" inert={isMobileArticleOpen}>
                {listPanel}
              </div>

              {isMobileArticleOpen
                ? <div className="sheet-enter fixed inset-0 z-50 bg-card">{articlePanel}</div>
                : null}
            </>
          )}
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
              <Link to="/feeds">Manage feeds</Link>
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
  mode: ReaderMode;
}) {
  if (hasNoSubscriptions) {
    return (
      <EmptyState
        action={(
          <Button asChild>
            <Link to="/feeds#add">Add a feed</Link>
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
  mode: ReaderMode;
  subscription?: SubscriptionDto | undefined;
  subscriptionCount: number;
  subscriptionsLoaded: boolean;
  unreadCount: number;
}) {
  const showToast = useToast();
  const isDesktop = useIsDesktop();
  const location = useLocation();
  const navigate = useNavigate();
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
  const diagnosticsId = useId();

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
    queryFn: async ({ pageParam }) => {
      const page = await api.getEntries({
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
      });

      // A ranked page is fetched from its site there and then, which changes
      // the feed's unread count and when it was last updated.
      if (page.isRanked) {
        void queryClient.invalidateQueries({
          queryKey: ["subscriptions"],
        });
      }

      return page;
    },
    queryKey: [
      "entries",
      { feedId, mode, ...todayRange },
    ],
    // Coming back from a story opened in another tab shouldn't reshuffle a
    // ranked list around the reader's place in it.
    refetchOnWindowFocus: query => !selectedId || !query.state.data?.pages[0]?.isRanked,
    retry: false,
    // Entries only change when the worker polls, so navigating between feeds
    // should reuse the cached list rather than refetch it immediately.
    staleTime: READER_STALE_TIME_MS,
  });
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = entriesQuery;
  const selectedEntryQuery = useQuery({
    enabled: !!selectedId,
    queryFn: () => api.getEntry(selectedId!),
    queryKey: ["entry", selectedId],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: ARTICLE_STALE_TIME_MS,
  });
  const listedEntries = useMemo(
    () => entriesQuery.data?.pages.flatMap(page => page.entries) ?? [],
    [entriesQuery.data],
  );
  const isRanked = entriesQuery.data?.pages[0]?.isRanked ?? false;
  const openArticle = selectedEntryQuery.data;
  const isOpenArticleReachable = !!openArticle && isPositionLoaded(listedEntries, openArticle, hasNextPage);
  // Keep the open article in the list after a refresh leaves it out, so the
  // reader's place, and with it previous and next, isn't lost.
  const entries = useMemo(() => {
    const isInRange = !todayRange
      || (!!openArticle?.publishedAt && openArticle.publishedAt >= todayRange.publishedAfter && openArticle.publishedAt < todayRange.publishedBefore);
    const belongsHere = openArticle && entriesQuery.isSuccess && isInRange && (!feedId || openArticle.feed.id === feedId);

    return belongsHere && isOpenArticleReachable
      ? withEntry(listedEntries, toListItem(openArticle), { isRanked })
      : listedEntries;
  }, [
    entriesQuery.isSuccess,
    feedId,
    isOpenArticleReachable,
    isRanked,
    listedEntries,
    openArticle,
    todayRange,
  ]);
  const selectedListItem = useMemo(
    () => entries.find(entry => entry.id === selectedId) ?? null,
    [entries, selectedId],
  );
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
    onError: (error, entry) => {
      markReadStateWriteFailed();
      showToast(`Couldn't mark that as ${entry.isRead ? "unread" : "read"}. ${getErrorMessage(error)}`, "error");
    },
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
    onError: (error) => {
      markReadStateWriteFailed();
      showToast(`Couldn't save what you've read. ${getErrorMessage(error)}`, "error");
    },
    onMutate: async (entry: ReadStateTarget) => {
      await cancelReadStateRefetches();
      setCachedEntryRead(entry, true);
    },
    onSettled: reconcileReadState,
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const markRead = markReadMutation.mutate;
  const undoMarkAllReadMutation = useMutation({
    mutationFn: api.undoMarkAllRead,
    mutationKey: READ_STATE_MUTATION_KEY,
    onError: (error) => {
      showToast(`Couldn't undo that. ${getErrorMessage(error)}`, "error");
    },
    // An earlier write may have failed while this one was still queued.
    onSettled: reconcileReadState,
    onSuccess: invalidateReaderData,
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const undoMarkAllRead = undoMarkAllReadMutation.mutate;
  const markAllReadMutation = useMutation({
    mutationFn: () => api.markAllRead({
      ...(feedId
        ? { feedId }
        : {}),
      ...todayRange,
    }),
    mutationKey: READ_STATE_MUTATION_KEY,
    onError: (error) => {
      markReadStateWriteFailed();
      showToast(`Couldn't mark everything as read. ${getErrorMessage(error)}`, "error");
    },
    onSettled: reconcileReadState,
    onSuccess: async ({ count, markedAt }) => {
      showToast(
        `Marked ${count} ${count === 1
          ? "post"
          : "posts"} as read.`,
        "default",
        count > 0
          ? {
              label: "Undo",
              onClick: () => undoMarkAllRead(markedAt),
            }
          : undefined,
      );
      await invalidateReaderData();
    },
    scope: READ_STATE_MUTATION_SCOPE,
  });
  const markAllRead = markAllReadMutation.mutate;
  const toggleRead = toggleReadMutation.mutate;
  const refreshMutation = useMutation({
    mutationFn: (id: string) => api.refreshSubscription(id),
    onError: (error) => {
      showToast(`Couldn't refresh this feed. ${getErrorMessage(error)}`, "error");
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

  // Only an article that has arrived counts as read, not one that was still
  // loading or never could.
  const hasLoadedArticle = !!selectedEntry;

  useEffect(() => {
    selectedEntryRef.current = hasLoadedArticle
      ? selectedReadState
      : null;
  }, [hasLoadedArticle, selectedReadState]);

  useEffect(() => {
    if (mode === "unread")
      return;

    if (!selectedId || !hasLoadedArticle)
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
    hasLoadedArticle,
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

  // Unread marks an article as the reader moves on from it. Putting the app
  // away is moving on too, and may be the last chance to save it.
  useEffect(() => {
    if (mode !== "unread" || !selectedId)
      return;

    const handleVisibilityChange = () => {
      const entry = selectedEntryRef.current;

      if (document.visibilityState === "hidden" && entry && !entry.isRead && !suppressAutoReadRef.current.has(entry.id))
        markEntryRead(entry);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [markEntryRead, mode, selectedId]);

  // Opening an article adds one step to the browser's history, however many
  // are read after it, so Back leads to the list rather than through each one.
  const isClosingRef = useRef(false);
  const openedFromList = (location.state as ReaderLocationState | null)?.openedFromList ?? false;

  useEffect(() => {
    isClosingRef.current = false;
  }, [selectedId]);

  const handleSelect = useCallback((entryId: string) => {
    suppressAutoReadRef.current.delete(entryId);
    lastAutoMarkedRef.current = null;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("entry", entryId);
      return next;
    }, {
      replace: !!selectedId,
      state: {
        openedFromList: selectedId
          ? openedFromList
          : true,
      } satisfies ReaderLocationState,
    });
  }, [openedFromList, selectedId, setSearchParams]);

  const handleCloseDetail = useCallback(() => {
    if (isClosingRef.current)
      return;

    if (openedFromList) {
      isClosingRef.current = true;
      navigate(-1);
      return;
    }

    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("entry");
      return next;
    }, { replace: true });
  }, [navigate, openedFromList, setSearchParams]);

  const handleToggleRead = useCallback((entry: EntryDto) => {
    if (entry.isRead)
      suppressAutoReadRef.current.add(entry.id);
    else
      suppressAutoReadRef.current.delete(entry.id);

    toggleRead(entry);
  }, [toggleRead]);

  // A slip here touches every unread post in view, so the first press only
  // arms the action and a second within a few seconds confirms it.
  const loadedUnreadCount = useMemo(() => entries.filter(entry => !entry.isRead).length, [entries]);
  const markAllCount = mode === "today"
    ? loadedUnreadCount
    : unreadCount;
  const canMarkAllRead = (markAllCount > 0 || (mode === "today" && hasNextPage)) && !markAllReadMutation.isPending;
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
      handleCloseDetail();
    }

    markAllRead();
  }, [
    canMarkAllRead,
    handleCloseDetail,
    isMarkAllArmed,
    markAllRead,
    mode,
    selectedId,
  ]);

  useEffect(() => {
    if (!isMarkAllArmed)
      return;

    const timeout = window.setTimeout(setIsMarkAllArmed, MARK_ALL_CONFIRM_MS, false);
    return () => window.clearTimeout(timeout);
  }, [isMarkAllArmed]);

  const selectedIndex = useMemo(
    () => selectedId
      ? entries.findIndex(entry => entry.id === selectedId)
      : -1,
    [entries, selectedId],
  );
  const loadedPageCount = entriesQuery.data?.pages.length ?? 0;
  const previousEntry = selectedIndex > 0
    ? entries[selectedIndex - 1] ?? null
    : null;
  const nextEntry = selectedId
    ? (selectedIndex >= 0
        ? entries[selectedIndex + 1] ?? null
        : null)
    : entries[0] ?? null;

  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || entriesQuery.isFetchNextPageError)
      return;

    const isNearEnd = selectedIndex >= 0 && selectedIndex >= entries.length - 3;
    // An article opened by link may sit further down than the first page.
    const isBeyondLoaded = !!openArticle && !isOpenArticleReachable && loadedPageCount < MAX_CATCH_UP_PAGES;

    if (isNearEnd || isBeyondLoaded)
      void fetchNextPage();
  }, [
    entries.length,
    entriesQuery.isFetchNextPageError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isOpenArticleReachable,
    loadedPageCount,
    openArticle,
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
          if (isMarkAllArmed)
            setIsMarkAllArmed(false);
          else if (selectedId)
            handleCloseDetail();
          else
            return;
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

  const openUnreadCount = selectedReadState && !selectedReadState.isRead
    ? 1
    : 0;
  const isCaughtUp = mode === "unread" && subscriptionsLoaded && entries.length > 0 && !hasNextPage && unreadCount <= openUnreadCount;
  const articleEnd: ArticleEnd = nextEntry
    ? "next"
    : isCaughtUp
      ? "caught-up"
      : selectedIndex >= 0
        ? "last"
        : "unknown";
  const markAllLabel = markAllReadMutation.isPending
    ? "Marking..."
    : isMarkAllArmed
      ? mode === "today" && hasNextPage
        ? "Mark all of today as read?"
        : `Mark ${markAllCount} as read?`
      : "Mark all as read";

  return (
    <ReaderView
      article={{
        end: articleEnd,
        entry: selectedEntry,
        error: selectedEntry
          ? null
          : selectedEntryQuery.error,
        id: selectedId,
        next: nextEntry,
        preview: selectedListItem,
        previous: previousEntry,
        transition: articleTransition,
      }}
      diagnostics={debugOpen
        ? (
            <DebugPanel
              debug={debugQuery.data}
              error={debugQuery.error}
              id={diagnosticsId}
              isLoading={debugQuery.isLoading}
              onRetry={() => void debugQuery.refetch()}
            />
          )
        : null}
      emptyState={getReaderEmptyState({
        feedName,
        hasNoSubscriptions: subscriptionsLoaded && subscriptionCount === 0,
        mode,
      })}
      entries={entries}
      entriesError={entries.length
        ? null
        : entriesQuery.error}
      feedHealth={feedHealth}
      feedLabelsByFeedId={feedLabelsByFeedId}
      feedName={feedName}
      hasMoreEntries={hasNextPage}
      isCaughtUp={isCaughtUp}
      isDesktop={isDesktop}
      isEntriesLoading={entriesQuery.isLoading}
      isLoadingMoreEntries={isFetchingNextPage}
      isMarkAllArmed={isMarkAllArmed}
      markAll={{
        isDisabled: !canMarkAllRead,
        label: markAllLabel,
        onPress: handleMarkAllRead,
      }}
      mode={mode}
      onCloseArticle={handleCloseDetail}
      onLoadMoreEntries={handleLoadMoreEntries}
      onNext={handleNext}
      onPrefetch={prefetchEntry}
      onPrevious={handlePrevious}
      onRetryArticle={() => void selectedEntryQuery.refetch()}
      onRetryEntries={() => void entriesQuery.refetch()}
      onSelect={handleListSelect}
      onToggleRead={handleToggleRead}
      subscriptionActions={subscription
        ? (
            <>
              <Button disabled={refreshMutation.isPending} onClick={() => refreshMutation.mutate(subscription.id)} size="sm" variant="outline">
                <RefreshCw />
                {refreshMutation.isPending ? "Checking..." : "Refresh"}
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to={`/feeds?edit=${subscription.id}`}>
                  <Pencil />
                  Edit
                </Link>
              </Button>
              <Button
                aria-controls={diagnosticsId}
                aria-expanded={debugOpen}
                onClick={() => setDebugOpen(value => !value)}
                size="sm"
                variant={debugOpen ? "secondary" : "ghost"}
              >
                <Terminal />
                Diagnostics
              </Button>
            </>
          )
        : null}
    />
  );
}
