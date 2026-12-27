import type { FeedDebugDto } from "@rss-boi/shared";
import { Terminal } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LoadError, LoadingNotice } from "./common";
import { formatLastAttemptedFetch, formatLastSuccessfulFetch, formatNextFetch } from "./format";

export function DebugPanel({
  debug,
  error,
  id,
  isLoading,
  onRetry,
}: {
  debug: FeedDebugDto | undefined;
  error: unknown;
  id: string;
  isLoading: boolean;
  onRetry: () => void;
}) {
  return (
    <Card id={id}>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Diagnostics</h2>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading
          ? <LoadingNotice className="justify-start py-0">Loading diagnostics...</LoadingNotice>
          : error
            ? <LoadError error={error} onRetry={onRetry} title="Couldn't load diagnostics" />
            : debug
              ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-2 break-words text-sm text-muted-foreground">
                      <span>
                        Status code:
                        {" "}
                        {debug.feed.lastResponseStatus ?? "No response stored"}
                      </span>
                      <span>
                        Content-Type:
                        {" "}
                        {debug.feed.lastResponseContentType ?? "Unknown"}
                      </span>
                      <span>{formatLastAttemptedFetch(debug.feed.lastFetchedAt)}</span>
                      <span>{formatLastSuccessfulFetch(debug.feed.lastSuccessAt)}</span>
                      <span>{formatNextFetch(debug.feed.nextFetchAt)}</span>
                      <span>
                        Failure count:
                        {" "}
                        {debug.feed.failureCount}
                      </span>
                      {debug.feed.lastError
                        ? (
                            <span className="text-destructive">
                              Last error:
                              {" "}
                              {debug.feed.lastError}
                            </span>
                          )
                        : null}
                    </div>
                    <pre className="rounded-lg border bg-secondary p-4 font-mono text-xs text-secondary-foreground overflow-auto max-h-[360px] whitespace-pre-wrap break-words">
                      {debug.feed.lastResponseBody ?? "No stored response body yet."}
                    </pre>
                  </div>
                )
              : <p className="text-sm text-muted-foreground">There's nothing recorded for this feed yet.</p>}
      </CardContent>
    </Card>
  );
}
