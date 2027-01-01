import type { EntryDto, EntryListItemDto } from "@rss-boi/shared";
import { ArrowLeft, Check, ChevronDown, ChevronUp, CircleDot, Download, ExternalLink, FileText } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api } from "@/lib/api";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { BoiTile, LoadError } from "./common";
import { downloadBlob } from "./dom";
import { getEntryArticleHtml, getEntryFeedLabel, getEntryImageHtml, getEntryLabel, getImageSourcesFromHtml } from "./entries";
import { EntryComments } from "./EntryComments";
import { getErrorMessage } from "./errors";
import { formatDate } from "./format";
import { ReaderOptionsButton } from "./ReaderOptions";
import { useToast } from "./toast-context";

// j/k and the previous/next controls move through the list like turning
// pages, so the incoming article arrives from the direction of travel.
export type ArticleTransition = "fade" | "next" | "previous";

/** What follows the last line of an article. `unknown` is an article opened by link, out of the list's reach. */
export type ArticleEnd = "caught-up" | "last" | "next" | "unknown";

function ArticleSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4 motion-safe:animate-pulse">
      {[
        "w-full",
        "w-11/12",
        "w-10/12",
        "w-full",
        "w-2/3",
      ].map((width, index) => (
        // eslint-disable-next-line react/no-array-index-key -- a fixed list of placeholder lines
        <span className={cn("h-4 rounded-full bg-secondary", width)} key={index} />
      ))}
    </div>
  );
}

function ArticleEnding({
  end,
  isMobile,
  nextEntry,
  onBack,
  onNext,
}: {
  end: ArticleEnd;
  isMobile: boolean;
  nextEntry: EntryListItemDto | null;
  onBack: () => void;
  onNext: () => void;
}) {
  if (end === "next" && nextEntry) {
    return (
      <button
        className="group flex w-full items-center justify-between gap-4 rounded-lg border border-border px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onNext}
        type="button"
      >
        <span className="min-w-0 space-y-0.5">
          <span className="block text-xs text-muted-foreground">Next article</span>
          <span className="block truncate font-medium text-foreground">{getEntryLabel(nextEntry)}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-y-0.5" />
      </button>
    );
  }

  const backButton = (
    <Button onClick={onBack} size="sm" variant="outline">
      {isMobile ? "Back to the list" : "Close article"}
    </Button>
  );

  if (end === "caught-up") {
    return (
      <div className="flex flex-wrap items-center gap-4">
        <BoiTile size={64} />
        <div className="min-w-0 flex-[1_1_12rem] space-y-1">
          <p className="font-semibold text-foreground">All caught up</p>
          <p className="text-sm text-muted-foreground">That was the last unread post. The Boi will keep watch.</p>
        </div>
        {backButton}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {end === "last"
          ? "That's the last article in this list."
          : "You opened this article from a link."}
      </p>
      {backButton}
    </div>
  );
}

export function ArticlePanel({
  articleId,
  emptyState,
  end,
  entry,
  error,
  feedLabelsByFeedId,
  isMobile = false,
  nextEntry,
  onBack,
  onNext,
  onPrevious,
  onRetry,
  onToggleRead,
  preview,
  previousEntry,
  transition,
}: {
  articleId: string | null;
  emptyState?: React.ReactNode;
  end: ArticleEnd;
  entry: EntryDto | null;
  error: unknown;
  feedLabelsByFeedId: ReadonlyMap<string, string>;
  isMobile?: boolean;
  nextEntry: EntryListItemDto | null;
  onBack: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onRetry: () => void;
  onToggleRead: (entry: EntryDto) => void;
  /** The list's copy, which has the title before the article itself arrives. */
  preview: EntryListItemDto | null;
  previousEntry: EntryListItemDto | null;
  transition: ArticleTransition;
}) {
  const showToast = useToast();
  const [activeDownload, setActiveDownload] = useState<"images" | "pdf" | null>(null);
  const articleContentRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const heading = entry ?? preview;
  const hasHeading = !!heading;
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

    return renderedSources.length
      ? renderedSources
      : imageSources;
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
      const problem = kind === "images"
        ? "Couldn't download the images."
        : "Couldn't create the PDF.";
      showToast(`${problem} ${getErrorMessage(downloadError)}`, "error");
    }
    finally {
      setActiveDownload(null);
    }
  }, [entry, getRenderedImageSources, showToast]);

  // Focus moves with the reader: it announces the title, and lets Space and
  // the arrow and page keys scroll the article straight away.
  useEffect(() => {
    if (!articleId)
      return;

    scrollAreaRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [articleId, hasHeading]);

  if (!articleId) {
    return (
      <section aria-label="Article" className="flex h-full min-h-0 flex-col items-center justify-center overflow-hidden rounded-xl bg-card">
        {emptyState}
      </section>
    );
  }

  const Heading = isMobile
    ? "h1"
    : "h2";
  const readToggleLabel = (entry ?? preview)?.isRead
    ? "Mark unread"
    : "Mark read";
  const ReadToggleIcon = (entry ?? preview)?.isRead
    ? CircleDot
    : Check;
  const isLoading = !entry && !error;
  const labelClassName = isMobile
    ? "max-md:sr-only"
    : undefined;
  const textButtonProps = isMobile
    ? { className: "max-md:w-11 max-md:px-0", size: "default" as const, variant: "ghost" as const }
    : { size: "sm" as const, variant: "ghost" as const };
  const toolbar = {
    next: (
      <Button aria-label="Next article" disabled={!nextEntry} onClick={onNext} size="icon" title="Next article (j)" variant="ghost">
        <ChevronDown />
      </Button>
    ),
    original: heading?.url
      ? (
          <Button asChild {...textButtonProps} title="Open the original post (o)">
            <a href={heading.url} rel="noreferrer" target="_blank">
              <ExternalLink />
              <span className={labelClassName}>Open original</span>
            </a>
          </Button>
        )
      : null,
    previous: (
      <Button aria-label="Previous article" disabled={!previousEntry} onClick={onPrevious} size="icon" title="Previous article (k)" variant="ghost">
        <ChevronUp />
      </Button>
    ),
    readToggle: (
      <Button
        {...textButtonProps}
        disabled={!entry}
        onClick={() => {
          if (entry)
            onToggleRead(entry);
        }}
        title={`${readToggleLabel} (m)`}
      >
        <ReadToggleIcon />
        <span className={labelClassName}>{readToggleLabel}</span>
      </Button>
    ),
  };

  return (
    <section
      aria-label="Article"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden bg-card",
        isMobile
          ? "pt-[env(safe-area-inset-top)]"
          : "rounded-xl",
      )}
      data-article-panel
    >
      <p className="sr-only" role="status">{isLoading ? "Loading article" : ""}</p>

      {isMobile
        ? null
        : (
            <div className="flex flex-none items-center justify-between gap-2 border-b border-border px-3 py-2">
              <div className="flex items-center gap-1">
                {toolbar.previous}
                {toolbar.next}
                <ReaderOptionsButton variant="popover" />
              </div>
              <div className="flex items-center gap-1">
                {toolbar.readToggle}
                {toolbar.original}
              </div>
            </div>
          )}

      <ScrollArea
        className="flex-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        ref={scrollAreaRef}
        tabIndex={0}
      >
        <article className="article-enter reading-column mx-auto px-5 pb-12 pt-7 sm:px-8 sm:pt-12" data-enter={transition} key={articleId}>
          {heading
            ? (
                <header className="mb-8 space-y-3">
                  <p className="flex flex-wrap items-center gap-x-2 font-sans text-sm text-muted-foreground">
                    <span className="font-medium text-foreground/80">{getEntryFeedLabel(heading, feedLabelsByFeedId)}</span>
                    <span aria-hidden="true">&middot;</span>
                    <time dateTime={heading.publishedAt ?? undefined}>{formatDate(heading.publishedAt)}</time>
                  </p>
                  <Heading
                    className="reading-title text-balance text-foreground focus:outline-none"
                    ref={headingRef}
                    tabIndex={-1}
                  >
                    {getEntryLabel(heading)}
                  </Heading>
                </header>
              )
            : null}

          {entry
            ? (
                <>
                  <div
                    className="prose-article"
                    dangerouslySetInnerHTML={{ __html: articleHtml ?? "" }}
                    ref={articleContentRef}
                  />

                  {entry.commentsUrl
                    ? <EntryComments commentsUrl={entry.commentsUrl} entryId={entry.id} />
                    : null}

                  <footer className="mt-14 space-y-6 border-t border-border pt-6 font-sans text-base">
                    <div className="flex flex-wrap gap-2">
                      {entry.url
                        ? (
                            <Button asChild size="sm" variant="outline">
                              <a href={entry.url} rel="noreferrer" target="_blank">
                                <ExternalLink />
                                Open original
                              </a>
                            </Button>
                          )
                        : null}
                      <Button disabled={activeDownload !== null} onClick={() => void handleDownload("pdf")} size="sm" variant="ghost">
                        <FileText />
                        {activeDownload === "pdf"
                          ? "Preparing PDF..."
                          : "Save as PDF"}
                      </Button>
                      {imageSources.length > 0
                        ? (
                            <Button disabled={activeDownload !== null} onClick={() => void handleDownload("images")} size="sm" variant="ghost">
                              <Download />
                              {activeDownload === "images"
                                ? "Preparing images..."
                                : "Download images"}
                            </Button>
                          )
                        : null}
                    </div>
                    <ArticleEnding
                      end={end}
                      isMobile={isMobile}
                      nextEntry={nextEntry}
                      onBack={onBack}
                      onNext={onNext}
                    />
                  </footer>
                </>
              )
            : (
                <div className="font-sans text-base">
                  {error
                    ? <LoadError className="border-transparent bg-transparent px-0" error={error} onRetry={onRetry} title="Couldn't open this article" />
                    : <ArticleSkeleton />}
                </div>
              )}
        </article>
      </ScrollArea>

      {isMobile
        ? (
            <div className="flex-none border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between px-1 md:px-6">
                <Button {...textButtonProps} onClick={onBack} title="Back to the list (Esc)">
                  <ArrowLeft />
                  <span className={labelClassName}>Back</span>
                </Button>
                <div className="flex flex-wrap items-center">
                  {toolbar.previous}
                  {toolbar.next}
                  {toolbar.readToggle}
                  <ReaderOptionsButton variant="sheet" />
                  {toolbar.original}
                </div>
              </div>
            </div>
          )
        : null}
    </section>
  );
}
