import type { AuthSession } from "@rss-boi/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, RefreshCw, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAppearance } from "./appearance-context";
import { AppShell } from "./AppShell";
import { LoginPage, SetupPage } from "./AuthPages";
import { StatusNotice } from "./common";
import { getQueryErrorMessage } from "./errors";
import { getFeedLabel } from "./feeds";
import { FeedsPage } from "./FeedsPage";
import { useOnlineStatus } from "./hooks";
import { READER_STALE_TIME_MS } from "./queries";
import { FeedRoute, ReaderRoute } from "./Reader";
import { SettingsPage } from "./SettingsPage";
import { readCachedJson, removeCachedJson, writeCachedJson } from "./storage";
import { SubscriptionsPage } from "./SubscriptionsPage";
import { ToastProvider } from "./ToastProvider";

const SESSION_CACHE_KEY = "rss-boi:session";

const STANDALONE_DISPLAY_MODE_QUERY = "(display-mode: standalone)";

type BadgePermissionState = NotificationPermission | "unsupported";

function supportsNotificationPermission() {
  return typeof Notification !== "undefined" && typeof Notification.requestPermission === "function";
}

function getNotificationPermission(): BadgePermissionState {
  if (!supportsNotificationPermission())
    return "unsupported";

  return Notification.permission;
}

function isAppleMobileDevice() {
  if (typeof navigator === "undefined")
    return false;

  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandaloneWebApp() {
  if (typeof window === "undefined" || typeof navigator === "undefined")
    return false;

  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY).matches || standaloneNavigator.standalone === true;
}

function BadgeSetupNotice({
  action,
  body,
  title,
}: {
  action?: React.ReactNode;
  body: string;
  title: string;
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-card/70 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="space-y-1">
          <p className="font-medium text-foreground">{title}</p>
          <p className="text-muted-foreground">{body}</p>
        </div>
      </div>
      {action
        ? <div className="shrink-0">{action}</div>
        : null}
    </div>
  );
}

function AuthenticatedApp({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const [badgePermission, setBadgePermission] = useState<BadgePermissionState>(() => getNotificationPermission());
  const [isBadgePermissionPending, setIsBadgePermissionPending] = useState(false);
  const [badgePermissionError, setBadgePermissionError] = useState<string | null>(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(() => isStandaloneWebApp());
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
  const isAppleMobile = useMemo(() => isAppleMobileDevice(), []);
  const supportsBadging = useMemo(() => typeof navigator !== "undefined" && "setAppBadge" in navigator, []);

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
    attachAppearanceAccount(userId);
  }, [attachAppearanceAccount, userId]);

  useEffect(() => {
    if (settingsQuery.data)
      hydrateAppearance(settingsQuery.data.readingPreferences, userId);
  }, [hydrateAppearance, settingsQuery.data, userId]);

  const selectedFeedId = useMemo(() => {
    if (!pathname.startsWith("/feeds/"))
      return null;

    return pathname.replace("/feeds/", "");
  }, [pathname]);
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

  useEffect(() => {
    if (typeof window === "undefined")
      return;

    const mediaQuery = window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY);
    const syncBadgeSupport = () => {
      setBadgePermission(getNotificationPermission());
      setIsStandaloneApp(isStandaloneWebApp());
    };

    mediaQuery.addEventListener("change", syncBadgeSupport);
    document.addEventListener("visibilitychange", syncBadgeSupport);

    return () => {
      mediaQuery.removeEventListener("change", syncBadgeSupport);
      document.removeEventListener("visibilitychange", syncBadgeSupport);
    };
  }, []);

  useEffect(() => {
    if (!("setAppBadge" in navigator))
      return;

    if (aggregateUnreadCount > 0)
      navigator.setAppBadge(aggregateUnreadCount);
    else
      navigator.clearAppBadge();
  }, [aggregateUnreadCount, badgePermission, isStandaloneApp]);

  const handleEnableBadgePermission = useCallback(async () => {
    if (!supportsNotificationPermission())
      return;

    setBadgePermissionError(null);
    setIsBadgePermissionPending(true);

    try {
      const permission = await Notification.requestPermission();
      setBadgePermission(permission);
    }
    catch (error) {
      setBadgePermissionError(error instanceof Error
        ? error.message
        : "Unable to enable unread badges.");
    }
    finally {
      setIsBadgePermissionPending(false);
    }
  }, []);

  const badgeSetupNotice = useMemo(() => {
    if (!isAppleMobile)
      return null;

    if (!isStandaloneApp) {
      return (
        <BadgeSetupNotice
          body="iPhone only shows unread badges for the Home Screen app. Add RSS Boi to your Home Screen from Safari, then open it from the app icon."
          title="Add RSS Boi to Home Screen"
        />
      );
    }

    if (!supportsBadging || badgePermission === "unsupported") {
      return (
        <BadgeSetupNotice
          body="Unread app-icon badges need iOS 16.4 or newer and the installed Home Screen app."
          title="Unread badges are unavailable on this iPhone"
        />
      );
    }

    if (badgePermission === "granted")
      return null;

    if (badgePermission === "denied") {
      return (
        <BadgeSetupNotice
          body="Notifications are blocked for RSS Boi on this iPhone. Re-enable them in Settings > Notifications > RSS Boi, then turn on Badges."
          title="Unread badges are blocked"
        />
      );
    }

    return (
      <BadgeSetupNotice
        action={(
          <Button disabled={isBadgePermissionPending} onClick={() => void handleEnableBadgePermission()} size="sm" variant="outline">
            {isBadgePermissionPending ? "Enabling..." : "Enable badges"}
          </Button>
        )}
        body={badgePermissionError ?? "iPhone requires notification permission before RSS Boi can show the unread count on its app icon."}
        title={badgePermissionError ? "Unable to enable unread badges" : "Enable unread badges on iPhone"}
      />
    );
  }, [
    badgePermission,
    badgePermissionError,
    handleEnableBadgePermission,
    isAppleMobile,
    isBadgePermissionPending,
    isStandaloneApp,
    supportsBadging,
  ]);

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
  };
  const handleLogout = () => logoutMutation.mutate();

  return (
    <ToastProvider>
      <AppShell
        onLogout={handleLogout}
        subscriptions={subscriptions}
        topNotice={badgeSetupNotice}
        unreadCount={aggregateUnreadCount}
      >
        <Routes>
          <Route element={<ReaderRoute {...readerRouteProps} mode="all" unreadCount={aggregateUnreadCount} />} path="/" />
          <Route element={<ReaderRoute {...readerRouteProps} mode="today" unreadCount={0} />} path="/today" />
          <Route element={<ReaderRoute {...readerRouteProps} mode="unread" unreadCount={aggregateUnreadCount} />} path="/unread" />
          <Route element={<SubscriptionsPage />} path="/subscriptions" />
          <Route element={<FeedsPage />} path="/feeds" />
          <Route element={<FeedRoute key={selectedFeedId} feedLabelsByFeedId={feedLabelsByFeedId} subscriptions={subscriptions} subscriptionsLoaded={subscriptionsLoaded} />} path="/feeds/:feedId" />
          <Route element={<SettingsPage onLogout={handleLogout} />} path="/settings" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </AppShell>
    </ToastProvider>
  );
}

export function App() {
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const cachedSession = useMemo(() => readCachedJson<AuthSession>(SESSION_CACHE_KEY), []);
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
  const session = sessionQuery.data ?? (sessionQuery.error ? null : cachedSession);
  const setupStatus = setupQuery.data ?? null;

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

  if ((sessionQuery.isLoading && !session) || (setupQuery.isLoading && !setupStatus)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2 text-muted-foreground">
          <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          <span>Loading...</span>
        </div>
      </div>
    );
  }

  if ((setupQuery.error && !setupStatus) || (sessionQuery.error && !session)) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <Card className="w-full max-w-lg">
          <CardHeader>
            <CardTitle className="text-xl">Unable to start RSS Boi</CardTitle>
            <CardDescription>
              {isOnline
                ? "RSS Boi couldn't reach its server. Check that the API is running, then try again."
                : "You're offline, and this device hasn't saved enough to open RSS Boi without a connection."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <StatusNotice
              body={getQueryErrorMessage(sessionQuery.error ?? setupQuery.error, isOnline)}
              icon={WifiOff}
              title={isOnline ? "Server unavailable" : "No connection"}
            />
            <Button
              onClick={async () => {
                await Promise.all([
                  queryClient.invalidateQueries({
                    queryKey: ["session"],
                  }),
                  queryClient.invalidateQueries({
                    queryKey: ["setup-status"],
                  }),
                ]);
              }}
              variant="outline"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!setupStatus?.setupCompleted)
    return <SetupPage />;

  if (!session?.user)
    return <LoginPage />;

  return <AuthenticatedApp userId={session.user.id} />;
}
