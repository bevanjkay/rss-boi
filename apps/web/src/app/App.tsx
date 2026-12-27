import type { AuthSession, UserDto } from "@rss-boi/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAppearance } from "./appearance-context";
import { AppShell } from "./AppShell";
import { LoginPage, SetupPage } from "./AuthPages";
import { useAppBadge } from "./badge-setup";
import { BadgeSetupNotice } from "./BadgeSetup";
import { BoiTile, LoadingNotice } from "./common";
import { getFeedLabel } from "./feeds";
import { useOnlineStatus } from "./hooks";
import { PageBoundary } from "./PageBoundary";
import { READER_STALE_TIME_MS } from "./queries";
import { FeedRoute, ReaderRoute } from "./Reader";
import { readCachedJson, removeCachedJson, writeCachedJson } from "./storage";
import { SubscriptionsPage } from "./SubscriptionsPage";
import { ToastProvider } from "./ToastProvider";

// Reading is the daily path; these are visited now and then.
const FeedsPage = lazy(() => import("./FeedsPage"));
const SettingsPage = lazy(() => import("./SettingsPage"));

const SESSION_CACHE_KEY = "rss-boi:session";

function AuthenticatedApp({ user }: { user: UserDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const subscriptionsQuery = useQuery({
    queryFn: api.getSubscriptions,
    queryKey: ["subscriptions"],
    retry: false,
    staleTime: READER_STALE_TIME_MS,
  });
  const subscriptions = useMemo(() => subscriptionsQuery.data ?? [], [subscriptionsQuery.data]);
  const subscriptionsLoaded = subscriptionsQuery.isSuccess;
  const { attachAccount: attachAppearanceAccount, hydrate: hydrateAppearance } = useAppearance();
  const settingsQuery = useQuery({
    queryFn: api.getSettings,
    queryKey: ["settings"],
    retry: false,
  });

  const logoutMutation = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      removeCachedJson(SESSION_CACHE_KEY);
      queryClient.removeQueries({
        queryKey: ["settings"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["session"],
      });
      navigate("/login");
    },
  });

  useEffect(() => {
    attachAppearanceAccount(user.id);
  }, [attachAppearanceAccount, user.id]);

  useEffect(() => {
    if (settingsQuery.data)
      hydrateAppearance(settingsQuery.data.readingPreferences, user.id);
  }, [hydrateAppearance, settingsQuery.data, user.id]);

  const aggregateUnreadCount = useMemo(
    () =>
      subscriptions.reduce(
        (total, subscription) =>
          subscription.includeInAggregateViews
            ? total + subscription.unreadCount
            : total,
        0,
      ),
    [subscriptions],
  );
  const badge = useAppBadge(aggregateUnreadCount);

  const feedLabelsByFeedId = useMemo(
    () => new Map(subscriptions.map(subscription => [
      subscription.feed.id,
      getFeedLabel(subscription),
    ])),
    [subscriptions],
  );

  const readerRouteProps = {
    feedHealth: undefined,
    feedId: undefined,
    feedLabelsByFeedId,
    feedName: undefined,
    subscription: undefined,
    subscriptionCount: subscriptions.length,
    subscriptionsLoaded,
    unreadCount: aggregateUnreadCount,
  };
  const handleLogout = () => logoutMutation.mutate();

  return (
    <ToastProvider>
      <AppShell
        onLogout={handleLogout}
        subscriptions={subscriptions}
        subscriptionsLoaded={subscriptionsLoaded}
        topNotice={badge.setup && badge.shouldOffer && pathname !== "/settings"
          ? <BadgeSetupNotice className="mb-4" onDismiss={badge.dismiss} setup={badge.setup} />
          : null}
        unreadCount={aggregateUnreadCount}
      >
        <PageBoundary key={pathname}>
          <Suspense fallback={<LoadingNotice>Loading...</LoadingNotice>}>
            <Routes>
              {/* Keyed so that each view starts afresh, at the top of its list. */}
              <Route element={<ReaderRoute key="all" {...readerRouteProps} mode="all" />} path="/" />
              <Route element={<ReaderRoute key="today" {...readerRouteProps} mode="today" />} path="/today" />
              <Route element={<ReaderRoute key="unread" {...readerRouteProps} mode="unread" />} path="/unread" />
              <Route element={<SubscriptionsPage />} path="/subscriptions" />
              <Route element={<FeedsPage />} path="/feeds" />
              <Route element={<FeedRoute key={pathname} feedLabelsByFeedId={feedLabelsByFeedId} subscriptions={subscriptions} subscriptionsLoaded={subscriptionsLoaded} />} path="/feeds/:feedId" />
              <Route element={<SettingsPage badgeSetup={badge.setup} isAdmin={user.role === "ADMIN"} onLogout={handleLogout} />} path="/settings" />
              <Route element={<Navigate replace to="/" />} path="*" />
            </Routes>
          </Suspense>
        </PageBoundary>
      </AppShell>
    </ToastProvider>
  );
}

function StartupProblem({ onRetry }: { onRetry: () => void }) {
  const isOnline = useOnlineStatus();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <BoiTile size={88} />
      <div className="max-w-sm space-y-1.5" role="alert">
        <h1 className="text-xl font-semibold tracking-tight">{isOnline ? "Can't reach your server" : "You're offline"}</h1>
        <p className="text-balance text-sm text-muted-foreground">
          {isOnline
            ? "RSS Boi's server isn't answering. It may be restarting. If this keeps up, ask whoever runs it."
            : "RSS Boi needs a connection the first time it opens on a device."}
        </p>
      </div>
      <Button onClick={onRetry} variant="outline">
        <RefreshCw />
        Try again
      </Button>
    </main>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const cachedSession = useMemo(() => readCachedJson<AuthSession>(SESSION_CACHE_KEY), []);
  const [hasRetried, setHasRetried] = useState(false);
  useEffect(() => removeCachedJson("rss-boi:setup-status"), []);
  const sessionQuery = useQuery({
    queryFn: api.getMe,
    queryKey: ["session"],
    retry: 3,
    retryDelay: attempt => Math.min(1000 * 2 ** attempt, 5000),
  });
  const setupQuery = useQuery({
    queryFn: api.getSetupStatus,
    queryKey: ["setup-status"],
    retry: 3,
    retryDelay: attempt => Math.min(1000 * 2 ** attempt, 5000),
  });
  const session = sessionQuery.data ?? cachedSession;

  useEffect(() => {
    if (sessionQuery.data?.user) {
      writeCachedJson(SESSION_CACHE_KEY, sessionQuery.data);
    }
    else if (sessionQuery.data) {
      removeCachedJson(SESSION_CACHE_KEY);
      queryClient.removeQueries({
        queryKey: ["settings"],
      });
    }
  }, [queryClient, sessionQuery.data]);

  // Someone who has signed in here goes straight to the app, even while the
  // server is slow or down: each view reports its own trouble and can retry.
  if (session?.user)
    return <AuthenticatedApp user={session.user} />;

  if (sessionQuery.isPending || setupQuery.isPending) {
    const isStruggling = hasRetried || sessionQuery.failureCount > 0 || setupQuery.failureCount > 0;

    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <LoadingNotice>{isStruggling ? "Still trying to reach the server..." : "Loading..."}</LoadingNotice>
      </main>
    );
  }

  if (sessionQuery.error || setupQuery.error) {
    return (
      <StartupProblem
        onRetry={() => {
          setHasRetried(true);
          void queryClient.invalidateQueries({
            queryKey: ["session"],
          });
          void queryClient.invalidateQueries({
            queryKey: ["setup-status"],
          });
        }}
      />
    );
  }

  if (!setupQuery.data.setupCompleted)
    return <SetupPage />;

  return <LoginPage serverName={setupQuery.data.instanceName} />;
}
