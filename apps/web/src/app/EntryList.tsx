import type { EntryListItemDto } from "@rss-boi/shared";
import { RefreshCw } from "lucide-react";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { LoadError } from "./common";
import { getEntryFeedLabel, getEntryLabel, getEntryPreview, groupEntriesByDay } from "./entries";
import { formatDate, formatListDate } from "./format";

const EntryListRow = memo(({
  entry,
  feedLabel,
  isSelected,
  onPrefetch,
  onSelect,
}: {
  entry: EntryListItemDto;
  /** Left out on a feed's own page, where every row would repeat it. */
  feedLabel: string | null;
  isSelected: boolean;
  onPrefetch: (entryId: string | null) => void;
  onSelect: (entryId: string) => void;
}) => {
  const titleId = `entry-${entry.id}-title`;
  const metaId = `entry-${entry.id}-meta`;
  const time = (
    <time
      className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground"
      dateTime={entry.publishedAt ?? undefined}
      title={formatDate(entry.publishedAt)}
    >
      {formatListDate(entry.publishedAt)}
    </time>
  );
  const title = (
    <span
      className={cn(
        "line-clamp-3 min-w-0 flex-1 leading-snug wrap-anywhere md:max-lg:text-base",
        entry.isRead
          ? "font-normal text-muted-foreground"
          : "font-semibold text-foreground",
      )}
      id={titleId}
    >
      {entry.isRead
        ? null
        : <span className="sr-only">Unread: </span>}
      {getEntryLabel(entry)}
    </span>
  );

  return (
    <button
      aria-current={isSelected
        ? "true"
        : undefined}
      aria-describedby={metaId}
      aria-labelledby={titleId}
      className={cn(
        "relative flex w-full scroll-mt-9 flex-col gap-1 rounded-lg border py-2.5 pl-7 pr-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:max-lg:gap-1.5 md:max-lg:py-3.5 md:max-lg:pl-9 md:max-lg:pr-4",
        isSelected
          ? "border-primary/70 bg-accent"
          : "border-transparent",
      )}
      data-entry-id={entry.id}
      onBlur={() => onPrefetch(null)}
      onClick={() => onSelect(entry.id)}
      onFocus={() => onPrefetch(entry.id)}
      onMouseEnter={() => onPrefetch(entry.id)}
      onMouseLeave={() => onPrefetch(null)}
      type="button"
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-3 top-3.5 h-2 w-2 rounded-full transition-[background-color,transform] duration-300 ease-out md:max-lg:left-4 md:max-lg:top-4.5",
          entry.isRead
            ? "scale-0 bg-transparent"
            : "bg-primary",
        )}
      />
      {feedLabel === null
        ? (
            <span className="flex w-full items-baseline justify-between gap-3">
              {title}
              <span id={metaId}>{time}</span>
            </span>
          )
        : (
            <>
              <span className="flex w-full items-baseline justify-between gap-3 text-xs" id={metaId}>
                <span className={cn("min-w-0 truncate font-medium", entry.isRead ? "text-muted-foreground" : "text-foreground")}>{feedLabel}</span>
                {time}
              </span>
              {title}
            </>
          )}
      <span aria-hidden="true" className="line-clamp-2 text-xs leading-relaxed text-muted-foreground wrap-anywhere md:max-lg:max-w-prose md:max-lg:text-sm">{getEntryPreview(entry)}</span>
    </button>
  );
});

const SKELETON_ROWS = [
  "w-3/4",
  "w-11/12",
  "w-2/3",
  "w-5/6",
  "w-3/5",
  "w-4/5",
];

function EntryListSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1 motion-safe:animate-pulse">
      {SKELETON_ROWS.map(width => (
        <div className="flex flex-col gap-2.5 py-3 pl-7 pr-3" key={width}>
          <span className="h-2.5 w-24 rounded-full bg-secondary" />
          <span className={cn("h-3.5 rounded-full bg-secondary", width)} />
          <span className="h-2.5 w-full rounded-full bg-secondary/60" />
        </div>
      ))}
    </div>
  );
}

// Start loading the next page while a few rows are still left to scroll,
// so reading down the list doesn't stall at the bottom.
const LOAD_MORE_LOOKAHEAD_ROWS = 5;

// Long enough that moving the pointer across the list doesn't fetch every row it crosses.
const PREFETCH_DELAY_MS = 100;

export function EntryListPanel({
  emptyState,
  entries,
  error,
  feedLabelsByFeedId,
  hasMore,
  isLoading,
  isLoadingMore,
  notice,
  onLoadMore,
  onPrefetch,
  onRetry,
  onSelect,
  selectedId,
  showDays,
  showFeeds,
}: {
  emptyState: React.ReactNode;
  entries: EntryListItemDto[];
  error: unknown;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  hasMore?: boolean | undefined;
  isLoading: boolean;
  isLoadingMore?: boolean | undefined;
  notice?: React.ReactNode;
  onLoadMore?: (() => void) | undefined;
  onPrefetch: (entryId: string) => void;
  onRetry: () => void;
  onSelect: (entryId: string) => void;
  selectedId: string | null;
  showDays: boolean;
  showFeeds: boolean;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelect);
  const prefetchTimerRef = useRef<number | undefined>(undefined);
  const loadMore = useCallback(() => {
    if (hasMore && !isLoadingMore)
      onLoadMore?.();
  }, [hasMore, isLoadingMore, onLoadMore]);
  const loadMoreRef = useRef(loadMore);
  const selectEntry = useCallback((entryId: string) => onSelectRef.current(entryId), []);
  const schedulePrefetch = useCallback((entryId: string | null) => {
    window.clearTimeout(prefetchTimerRef.current);

    if (entryId)
      prefetchTimerRef.current = window.setTimeout(onPrefetch, PREFETCH_DELAY_MS, entryId);
  }, [onPrefetch]);
  const lookaheadEntryId = entries[Math.max(0, entries.length - LOAD_MORE_LOOKAHEAD_ROWS)]?.id;
  const days = useMemo(() => showDays
    ? groupEntriesByDay(entries)
    : [
        { entries, label: "" },
      ], [entries, showDays]);
  const isFirstLoad = isLoading && !entries.length;

  useEffect(() => {
    onSelectRef.current = onSelect;
    loadMoreRef.current = loadMore;
  }, [loadMore, onSelect]);

  useEffect(() => () => window.clearTimeout(prefetchTimerRef.current), []);

  useEffect(() => {
    if (!selectedId)
      return;

    listRef.current
      ?.querySelector(`[data-entry-id="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  useEffect(() => {
    const row = hasMore && lookaheadEntryId
      ? listRef.current?.querySelector(`[data-entry-id="${CSS.escape(lookaheadEntryId)}"]`)
      : null;

    if (!row || typeof IntersectionObserver === "undefined")
      return;

    const observer = new IntersectionObserver((records) => {
      if (records.some(record => record.isIntersecting))
        loadMoreRef.current();
    });

    observer.observe(row);
    return () => observer.disconnect();
  }, [hasMore, lookaheadEntryId]);

  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card">
      <p className="sr-only" role="status">{isFirstLoad ? "Loading posts" : ""}</p>
      <ScrollArea className="flex-1 p-2" ref={listRef}>
        {error
          ? <div className="grid min-h-full place-items-center"><LoadError className="max-w-xl border-transparent bg-transparent" error={error} onRetry={onRetry} title="Couldn't load your posts" /></div>
          : isFirstLoad
            ? <EntryListSkeleton />
            : entries.length
              ? (
                  <div className="flex flex-col gap-1">
                    {notice}
                    {days.map(day => (
                      <Fragment key={day.label}>
                        {day.label
                          ? <h2 className="sticky top-0 z-10 -mx-2 bg-card py-2 pl-9.5 pr-3 text-xs font-medium text-muted-foreground md:max-lg:pl-11.5">{day.label}</h2>
                          : null}
                        {day.entries.map(entry => (
                          <EntryListRow
                            entry={entry}
                            feedLabel={showFeeds
                              ? getEntryFeedLabel(entry, feedLabelsByFeedId)
                              : null}
                            isSelected={selectedId === entry.id}
                            key={entry.id}
                            onPrefetch={schedulePrefetch}
                            onSelect={selectEntry}
                          />
                        ))}
                      </Fragment>
                    ))}
                    {hasMore
                      ? (
                          <Button
                            className="mt-1 w-full"
                            disabled={isLoadingMore}
                            onClick={loadMore}
                            type="button"
                            variant="ghost"
                          >
                            {isLoadingMore
                              ? (
                                  <>
                                    <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                                    Loading...
                                  </>
                                )
                              : "Load more"}
                          </Button>
                        )
                      : null}
                  </div>
                )
              : <div className="grid min-h-full place-items-center">{emptyState}</div>}
      </ScrollArea>
    </div>
  );
}
