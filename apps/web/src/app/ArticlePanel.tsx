import type { EntryDto, EntryListItemDto } from "@rss-boi/shared";
import { ArrowLeft, BookOpen, Check, ChevronDown, ChevronUp, CircleDot, Download, ExternalLink, FileText, RefreshCw, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api } from "@/lib/api";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { EmptyState, StatusNotice } from "./common";
import { downloadBlob } from "./dom";
import { getEntryArticleHtml, getEntryFeedLabel, getEntryImageHtml, getEntryLabel, getImageSourcesFromHtml } from "./entries";
import { getErrorMessage } from "./errors";
import { formatDate } from "./format";
import { ReaderOptionsButton } from "./ReaderOptions";
import { useToast } from "./toast-context";

// j/k and the previous/next controls move through the list like turning
// pages, so the incoming article arrives from the direction of travel.
export type ArticleTransition = "fade" | "next" | "previous";

export function EntryDetailPanel({
  entry,
  error,
  feedLabelsByFeedId,
  isLoading,
  isMobile,
  nextEntry,
  onBack,
  onNext,
  onPrevious,
  onToggleRead,
  previousEntry,
  transition,
}: {
  entry: EntryDto | null;
  error: string | null;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  isLoading: boolean;
  isMobile?: boolean;
  nextEntry: EntryListItemDto | null;
  onBack?: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleRead: (entry: EntryDto) => void;
  previousEntry: EntryListItemDto | null;
  transition: ArticleTransition;
}) {
  const showToast = useToast();
  const [activeDownload, setActiveDownload] = useState<"images" | "pdf" | null>(null);
  const articleContentRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const entryId = entry?.id;
  // DOMPurify over a full article is expensive. Memoize on the article source
  // rather than the entry object: a read/unread toggle replaces the object but
  // leaves the content untouched, and useMemo compares string deps by value.
  const articleSource = entry
    ? getEntryArticleHtml(entry)
    : null;
  const articleHtml = useMemo(
    () => articleSource === null
      ? null
      : sanitizeArticleHtml(articleSource),
    [articleSource],
  );
  const imageHtml = entry
    ? getEntryImageHtml(entry)
    : null;
  const imageSources = useMemo(() => imageHtml
    ? getImageSourcesFromHtml(imageHtml)
    : [], [imageHtml]);
  const getRenderedImageSources = useCallback(() => {
    const renderedSources = Array.from(articleContentRef.current?.querySelectorAll("img") ?? [])
      .map(image => image.currentSrc || image.src)
      .filter((source): source is string => !!source);

    return renderedSources.length ? renderedSources : imageSources;
  }, [imageSources]);
  const handleDownload = useCallback(async (kind: "images" | "pdf") => {
    if (!entry)
      return;

    setActiveDownload(kind);

    try {
      if (kind === "images") {
        const download = await api.downloadEntryImagesZip(entry.id, getRenderedImageSources());
        downloadBlob(download.blob, download.filename ?? "rss-boi-images.zip");
      }
      else {
        const download = await api.downloadEntryPdf(entry.id, getRenderedImageSources());
        downloadBlob(download.blob, download.filename ?? "rss-boi-post.pdf");
      }
    }
    catch (downloadError) {
      showToast(
        getErrorMessage(downloadError, kind === "images"
          ? "Couldn't download the post's images."
          : "Couldn't create a PDF of this post."),
        "error",
      );
    }
    finally {
      setActiveDownload(null);
    }
  }, [entry, getRenderedImageSources, showToast]);

  useEffect(() => {
    if (!entryId)
      return;

    scrollAreaRef.current?.scrollTo({ top: 0 });

    if (isMobile)
      headingRef.current?.focus({ preventScroll: true });
  }, [entryId, isMobile]);

  const readToggleLabel = entry?.isRead ? "Mark unread" : "Mark read";
  const ReadToggleIcon = entry?.isRead ? CircleDot : Check;

  return (
    <section
      aria-label="Article"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden bg-card",
        isMobile ? "" : "rounded-xl",
      )}
    >
      {isLoading
        ? (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                Loading article...
              </div>
            </div>
          )
        : error
          ? (
              <div className="flex flex-1 items-center p-4 sm:p-6">
                <StatusNotice
                  body={error}
                  className="w-full"
                  icon={WifiOff}
                  title="Unable to load article"
                />
              </div>
            )
          : entry
            ? (
                <>
                  {isMobile
                    ? null
                    : (
                        <div className="flex flex-none items-center justify-between gap-2 border-b border-border px-3 py-2">
                          <div className="flex items-center gap-1">
                            <Button
                              aria-label="Previous article"
                              disabled={!previousEntry}
                              onClick={onPrevious}
                              size="icon"
                              title="Previous article (k)"
                              variant="ghost"
                            >
                              <ChevronUp className="h-4 w-4" />
                            </Button>
                            <Button
                              aria-label="Next article"
                              disabled={!nextEntry}
                              onClick={onNext}
                              size="icon"
                              title="Next article (j)"
                              variant="ghost"
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="flex items-center gap-1">
                            <ReaderOptionsButton variant="popover" />
                            <Button onClick={() => onToggleRead(entry)} size="sm" title={`${readToggleLabel} (m)`} variant="ghost">
                              <ReadToggleIcon className="h-4 w-4" />
                              {readToggleLabel}
                            </Button>
                            {entry.url
                              ? (
                                  <Button asChild size="sm" title="Open the original post (o)" variant="ghost">
                                    <a href={entry.url} rel="noreferrer" target="_blank">
                                      <ExternalLink className="h-4 w-4" />
                                      Open original
                                    </a>
                                  </Button>
                                )
                              : null}
                          </div>
                        </div>
                      )}

                  <ScrollArea className="flex-1" ref={scrollAreaRef}>
                    <article className="article-enter mx-auto max-w-[var(--reading-measure)] px-5 pb-12 pt-7 sm:px-8 sm:pt-12" data-enter={transition} key={entry.id}>
                      <header className="mb-8 space-y-3">
                        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                          <span className="font-medium text-foreground/80">{getEntryFeedLabel(entry, feedLabelsByFeedId)}</span>
                          <span aria-hidden="true">&middot;</span>
                          <time dateTime={entry.publishedAt ?? undefined}>{formatDate(entry.publishedAt)}</time>
                        </p>
                        <h2
                          className="reading-title text-balance text-foreground focus:outline-none"
                          ref={headingRef}
                          tabIndex={-1}
                        >
                          {getEntryLabel(entry)}
                        </h2>
                      </header>

                      <div
                        className="prose-article"
                        dangerouslySetInnerHTML={{ __html: articleHtml ?? "" }}
                        ref={articleContentRef}
                      />

                      <footer className="mt-14 space-y-6 border-t border-border pt-6">
                        <div className="flex flex-wrap gap-2">
                          {entry.url
                            ? (
                                <Button asChild size="sm" variant="outline">
                                  <a href={entry.url} rel="noreferrer" target="_blank">
                                    <ExternalLink className="h-4 w-4" />
                                    Open original
                                  </a>
                                </Button>
                              )
                            : null}
                          <Button disabled={activeDownload !== null} onClick={() => void handleDownload("pdf")} size="sm" variant="ghost">
                            <FileText className="h-4 w-4" />
                            {activeDownload === "pdf"
                              ? "Preparing PDF..."
                              : "Save as PDF"}
                          </Button>
                          {imageSources.length > 0
                            ? (
                                <Button disabled={activeDownload !== null} onClick={() => void handleDownload("images")} size="sm" variant="ghost">
                                  <Download className="h-4 w-4" />
                                  {activeDownload === "images"
                                    ? "Preparing images..."
                                    : "Download images"}
                                </Button>
                              )
                            : null}
                        </div>
                        {nextEntry
                          ? (
                              <button
                                className="group flex w-full items-center justify-between gap-4 rounded-lg border border-border px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={onNext}
                                type="button"
                              >
                                <span className="min-w-0 space-y-0.5">
                                  <span className="block text-xs text-muted-foreground">Next article</span>
                                  <span className="block truncate font-medium text-foreground">{getEntryLabel(nextEntry)}</span>
                                </span>
                                <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                              </button>
                            )
                          : (
                              <p className="text-sm text-muted-foreground">That's the last article in this list.</p>
                            )}
                      </footer>
                    </article>
                  </ScrollArea>

                  {isMobile
                    ? (
                        <div className="flex flex-none items-center justify-between border-t border-border bg-background/95 px-1 backdrop-blur">
                          <Button aria-label="Back to list" onClick={onBack} size="icon-lg" variant="ghost">
                            <ArrowLeft className="h-5 w-5" />
                          </Button>
                          <div className="flex items-center">
                            <Button aria-label="Previous article" disabled={!previousEntry} onClick={onPrevious} size="icon-lg" variant="ghost">
                              <ChevronUp className="h-5 w-5" />
                            </Button>
                            <Button aria-label="Next article" disabled={!nextEntry} onClick={onNext} size="icon-lg" variant="ghost">
                              <ChevronDown className="h-5 w-5" />
                            </Button>
                            <Button aria-label={readToggleLabel} onClick={() => onToggleRead(entry)} size="icon-lg" variant="ghost">
                              <ReadToggleIcon className="h-5 w-5" />
                            </Button>
                            <ReaderOptionsButton variant="sheet" />
                            {entry.url
                              ? (
                                  <Button aria-label="Open original" asChild size="icon-lg" variant="ghost">
                                    <a href={entry.url} rel="noreferrer" target="_blank">
                                      <ExternalLink className="h-5 w-5" />
                                    </a>
                                  </Button>
                                )
                              : null}
                          </div>
                        </div>
                      )
                    : null}
                </>
              )
            : (
                <div className="flex flex-1 items-center justify-center">
                  <EmptyState
                    body="Pick an article from the list, or press j to start reading."
                    icon={BookOpen}
                    title="Nothing selected"
                  />
                </div>
              )}
    </section>
  );
}
