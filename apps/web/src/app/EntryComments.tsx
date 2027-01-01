import type { CommentDto } from "@rss-boi/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ExternalLink } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { sanitizeCommentHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { LoadError, LoadingNotice } from "./common";
import { formatDate, formatRelativeTime } from "./format";

const COMMENTS_STALE_TIME_MS = 5 * 60_000;
const THREADS_PER_PAGE = 15;

// Long arguments run past a dozen levels deep, which would squeeze the text to
// nothing on a phone.
const MAX_INDENTED_DEPTH = 5;

function countReplies({ replies }: CommentDto): number {
  return replies.reduce((total, reply) => total + 1 + countReplies(reply), 0);
}

const Comment = memo(({ comment, depth }: { comment: CommentDto; depth: number }) => {
  const html = useMemo(() => comment.html === null
    ? null
    : sanitizeCommentHtml(comment.html), [comment.html]);
  const replyCount = countReplies(comment);

  return (
    <li className={cn(depth > 0 && depth <= MAX_INDENTED_DEPTH && "border-l border-border pl-3 sm:pl-4")}>
      <details open>
        <summary className="flex w-fit max-w-full cursor-pointer select-none list-none flex-wrap items-center gap-x-2 rounded-md py-1 font-sans text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch:py-2.5 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 transition-transform in-[details[open]>summary]:rotate-90 motion-reduce:transition-none" />
          <span className="min-w-0 break-words font-medium text-foreground/80">{comment.author ?? "Deleted"}</span>
          <span aria-hidden="true">&middot;</span>
          <time dateTime={comment.publishedAt} title={formatDate(comment.publishedAt)}>{formatRelativeTime(comment.publishedAt)}</time>
          {replyCount > 0
            ? (
                <span className="in-[details[open]>summary]:hidden">
                  {`${replyCount} ${replyCount === 1
                    ? "reply"
                    : "replies"} hidden`}
                </span>
              )
            : null}
        </summary>
        {html === null
          ? <p className="font-sans text-sm italic text-muted-foreground">This comment was deleted.</p>
          : <div className="prose-article prose-comment" dangerouslySetInnerHTML={{ __html: html }} />}
        {comment.replies.length > 0
          ? (
              <ul className="mt-4 space-y-4">
                {comment.replies.map(reply => <Comment comment={reply} depth={depth + 1} key={reply.id} />)}
              </ul>
            )
          : null}
      </details>
    </li>
  );
});

/** The discussion under a post. It's fetched when the post is opened, so it's as current as the site. */
export function EntryComments({ commentsUrl, entryId }: { commentsUrl: string; entryId: string }) {
  const [threadLimit, setThreadLimit] = useState(THREADS_PER_PAGE);
  const { data, error, isPending, refetch } = useQuery({
    queryFn: () => api.getEntryComments(entryId),
    queryKey: ["entry-comments", entryId],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: COMMENTS_STALE_TIME_MS,
  });
  const hiddenThreadCount = Math.max(0, (data?.comments.length ?? 0) - threadLimit);

  return (
    <section aria-label="Comments" className="mt-14 border-t border-border pt-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 font-sans">
        <h3 className="text-base font-semibold text-foreground">
          {data?.count
            ? `${data.count} ${data.count === 1
              ? "comment"
              : "comments"}`
            : "Comments"}
        </h3>
        <Button asChild size="sm" variant="ghost">
          <a href={commentsUrl} rel="noreferrer" target="_blank">
            <ExternalLink />
            Open on Hacker News
          </a>
        </Button>
      </div>
      {isPending
        ? <LoadingNotice className="justify-start py-0 font-sans">Loading comments...</LoadingNotice>
        : error
          ? <LoadError className="border-transparent bg-transparent px-0 font-sans" error={error} onRetry={() => void refetch()} title="Couldn't load the comments" />
          : data.comments.length > 0
            ? (
                <ul className="space-y-7">
                  {data.comments.slice(0, threadLimit).map(comment => <Comment comment={comment} depth={0} key={comment.id} />)}
                </ul>
              )
            : <p className="font-sans text-sm text-muted-foreground">No comments yet.</p>}
      {hiddenThreadCount > 0
        ? (
            <Button className="mt-8 font-sans" onClick={() => setThreadLimit(limit => limit + THREADS_PER_PAGE)} size="sm" variant="outline">
              {`Show more threads (${hiddenThreadCount} left)`}
            </Button>
          )
        : null}
    </section>
  );
}
