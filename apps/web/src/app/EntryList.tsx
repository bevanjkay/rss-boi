import type { EntryListItemDto } from "@rss-boi/shared";
import { RefreshCw, WifiOff } from "lucide-react";
import { memo, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { StatusNotice } from "./common";
import { getEntryFeedLabel, getEntryLabel, getEntryPreview } from "./entries";
import { formatDate, formatListDate } from "./format";

const EntryListRow = memo(({
  entry,
  feedLabel,
  isSelected,
  onPrefetch,
  onSelect,
}: {
  entry: EntryListItemDto;
  feedLabel: string;
  isSelected: boolean;
  onPrefetch: (entryId: string) => void;
  onSelect: (entryId: string) => void;
}) => {
  const titleId = `entry-${entry.id}-title`;
  const metaId = `entry-${entry.id}-meta`;

  return (
    <button
      aria-current={isSelected ? "true" : undefined}
      aria-describedby={metaId}
      aria-labelledby={titleId}
      className={cn(
        "flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors md:max-lg:px-4 md:max-lg:py-3.5 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isSelected ? "border-primary/70 bg-accent" : "border-transparent",
      )}
      data-entry-id={entry.id}
      onClick={() => onSelect(entry.id)}
      onFocus={() => onPrefetch(entry.id)}
      onMouseEnter={() => onPrefetch(entry.id)}
      type="button"
    >
      <span className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "mt-1.5 h-2 w-2 shrink-0 rounded-full transition-[background-color,transform] duration-300 ease-out",
            entry.isRead ? "scale-0 bg-transparent" : "bg-primary",
          )}
        />
        <span
          className={cn(
            "line-clamp-2 leading-snug",
            entry.isRead ? "font-normal text-muted-foreground" : "font-semibold text-foreground",
          )}
          id={titleId}
        >
          {entry.isRead
            ? null
            : <span className="sr-only">Unread: </span>}
          {getEntryLabel(entry)}
        </span>
      </span>
      <span aria-hidden="true" className="line-clamp-2 pl-4 text-xs leading-relaxed text-muted-foreground">{getEntryPreview(entry)}</span>
      <span className="flex items-center justify-between gap-3 pl-4 text-xs text-muted-foreground" id={metaId}>
        <span className="min-w-0 truncate">{feedLabel}</span>
        <time
          className="shrink-0 whitespace-nowrap tabular-nums"
          dateTime={entry.publishedAt ?? undefined}
          title={formatDate(entry.publishedAt)}
        >
          {formatListDate(entry.publishedAt)}
        </time>
      </span>
    </button>
  );
});

// Start loading the next page while a few rows are still left to scroll,
// so reading down the list doesn't stall at the bottom.
const LOAD_MORE_LOOKAHEAD_ROWS = 5;

export function EntryListPanel({
  emptyState,
  entries,
  error,
  feedLabelsByFeedId,
  hasMore,
  isLoading,
  isLoadingMore,
  onLoadMore,
  onPrefetch,
  onSelect,
  selectedId,
}: {
  emptyState: React.ReactNode;
  entries: EntryListItemDto[];
  error: string | null;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  hasMore?: boolean | undefined;
  isLoading: boolean;
  isLoadingMore?: boolean | undefined;
  onLoadMore?: (() => void) | undefined;
  onPrefetch: (entryId: string) => void;
  onSelect: (entryId: string) => void;
  selectedId: string | null;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelect);
  const loadMore = useCallback(() => {
    if (hasMore && !isLoadingMore)
      onLoadMore?.();
  }, [hasMore, isLoadingMore, onLoadMore]);
  const loadMoreRef = useRef(loadMore);
  const selectEntry = useCallback((entryId: string) => onSelectRef.current(entryId), []);
  const lookaheadEntryId = entries[Math.max(0, entries.length - LOAD_MORE_LOOKAHEAD_ROWS)]?.id;

  useEffect(() => {
    onSelectRef.current = onSelect;
    loadMoreRef.current = loadMore;
  }, [loadMore, onSelect]);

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
      <ScrollArea className="flex-1 p-2" ref={listRef}>
        {error
          ? (
              <StatusNotice
                body={error}
                className="m-1"
                icon={WifiOff}
                title="Unable to load entries"
              />
            )
          : isLoading && !entries.length
            ? (
                <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                  Loading entries...
                </div>
              )
            : entries.length
              ? (
                  <div className="flex flex-col gap-1">
                    {entries.map(entry => (
                      <EntryListRow
                        entry={entry}
                        feedLabel={getEntryFeedLabel(entry, feedLabelsByFeedId)}
                        isSelected={selectedId === entry.id}
                        key={entry.id}
                        onPrefetch={onPrefetch}
                        onSelect={selectEntry}
                      />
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
              : emptyState}
      </ScrollArea>
    </div>
  );
}
