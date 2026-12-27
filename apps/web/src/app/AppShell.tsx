import type { SubscriptionDto } from "@rss-boi/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CircleAlert, Inbox, Keyboard, ListFilter, LogOut, Rss, Settings, WifiOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation, useMatch, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-context";
import { StatusNotice } from "./common";
import { isEditableTarget } from "./dom";
import { getEntryLabel } from "./entries";
import { getFeedLabel, isFeedFailing, sortSubscriptions } from "./feeds";
import { HeaderSlotContext } from "./header-slot";
import { useIsDesktop, useKeyboardShortcutsEnabled, useOnlineStatus } from "./hooks";
import { ShortcutsDialog } from "./KeyboardShortcuts";
import { useSaveErrorToast } from "./save-error-toast";

const PAGE_TITLES: Record<string, string> = {
  "/": "All posts",
  "/feeds": "Manage feeds",
  "/settings": "Settings",
  "/subscriptions": "Feeds",
  "/today": "Today",
  "/unread": "Unread",
};

function getOpenFeed(pathname: string, subscriptions: SubscriptionDto[]) {
  return pathname.startsWith("/feeds/")
    ? subscriptions.find(item => item.feed.id === pathname.replace("/feeds/", ""))
    : undefined;
}

function SidebarLink({
  children,
  count = 0,
  icon: Icon,
  to,
}: {
  children: React.ReactNode;
  count?: number;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
}) {
  return (
    <NavLink
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-offset-2 outline-ring transition-colors focus-visible:outline-2 touch:py-3",
          isActive
            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      end
      to={to}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {children}
      {count > 0
        ? <span className="ml-auto pr-2.5 text-xs font-medium tabular-nums">{count}</span>
        : null}
    </NavLink>
  );
}

function MobileNavLink({
  active,
  children,
  icon: Icon,
  to,
}: {
  active?: boolean;
  children: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
}) {
  // NavLink only marks itself current on its own path, whatever it is told.
  const isMatch = !!useMatch(to);
  const isCurrent = active ?? isMatch;

  return (
    <Link
      aria-current={isCurrent
        ? "page"
        : undefined}
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-xs font-medium transition-colors md:flex-row md:gap-2 md:py-3 md:text-sm",
        isCurrent
          ? "bg-primary/15 text-primary-tint-text"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
      to={to}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="max-w-full truncate">{children}</span>
    </Link>
  );
}

export function AppShell({
  children,
  onLogout,
  subscriptions,
  subscriptionsLoaded,
  topNotice,
  unreadCount,
}: {
  children: React.ReactNode;
  onLogout: () => void;
  subscriptions: SubscriptionDto[];
  subscriptionsLoaded: boolean;
  topNotice?: React.ReactNode;
  unreadCount: number;
}) {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const isOnline = useOnlineStatus();
  const isDesktop = useIsDesktop();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsEnabled = useKeyboardShortcutsEnabled();
  const { preferences: { feedSort } } = useAppearance();
  const sortedSubscriptions = useMemo(() => sortSubscriptions(subscriptions, feedSort), [subscriptions, feedSort]);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const openFeed = getOpenFeed(pathname, subscriptions);
  const pageTitle = openFeed
    ? getFeedLabel(openFeed)
    : PAGE_TITLES[pathname] ?? "Feed";
  const pageUnreadCount = pathname === "/" || pathname === "/unread"
    ? unreadCount
    : openFeed?.unreadCount ?? 0;
  const openEntryId = searchParams.get("entry");
  // On touch an open article takes the whole screen, with its own way back.
  const isReading = !isDesktop && !!openEntryId;
  // Reads the article the page has loaded; it never fetches one itself.
  const { data: openEntry } = useQuery({
    enabled: false,
    queryFn: () => api.getEntry(openEntryId!),
    queryKey: ["entry", openEntryId],
  });
  const documentTitle = openEntry
    ? getEntryLabel(openEntry)
    : pageTitle;
  useSaveErrorToast();
  const offlineNotice = isOnline
    ? null
    : (
        <StatusNotice
          body="You can still read what's already loaded. New posts and articles need a connection."
          className="mb-4"
          icon={WifiOff}
          title="You're offline"
        />
      );

  useEffect(() => {
    document.title = `${unreadCount > 0
      ? `(${unreadCount}) `
      : ""}${documentTitle} · RSS Boi`;
  }, [documentTitle, unreadCount]);

  useEffect(() => {
    if (!shortcutsEnabled)
      return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target))
        return;

      event.preventDefault();
      setShortcutsOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shortcutsEnabled]);

  return (
    <HeaderSlotContext value={headerSlot}>
      <div className="min-h-screen bg-background">
        <div className="hidden min-h-screen lg:grid lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]">
          <a
            className="sr-only z-50 rounded-md bg-primary text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:px-3 focus:py-2"
            href="#main-content"
          >
            Skip to content
          </a>
          <aside className="flex h-dvh flex-col gap-2 border-r border-sidebar-border bg-sidebar p-4">
            <div className="flex items-center gap-2 px-3 py-4">
              <Rss className="h-5 w-5 text-primary" />
              <span className="text-lg font-semibold text-foreground">RSS Boi</span>
            </div>

            <nav aria-label="Views" className="flex flex-col gap-1">
              <SidebarLink icon={Inbox} to="/">All posts</SidebarLink>
              <SidebarLink icon={CalendarDays} to="/today">Today</SidebarLink>
              <SidebarLink count={unreadCount} icon={ListFilter} to="/unread">Unread</SidebarLink>
            </nav>

            <Separator className="my-2 bg-sidebar-border" />

            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <h2 className="px-3 text-xs font-medium text-sidebar-foreground">Feeds</h2>
              <ScrollArea className="-mx-1 min-h-0 flex-1 px-1">
                <nav aria-label="Feeds" className="flex flex-col gap-0.5">
                  {sortedSubscriptions.map(subscription => (
                    <NavLink
                      key={subscription.id}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-2 rounded-lg px-3 py-2 text-sm outline-ring transition-colors focus-visible:outline-2 touch:py-3",
                          isActive
                            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                        )}
                      to={`/feeds/${subscription.feed.id}`}
                    >
                      <span className="min-w-0 truncate">{getFeedLabel(subscription)}</span>
                      {isFeedFailing(subscription)
                        ? (
                            <span className="shrink-0 text-warning" title="This feed isn't updating">
                              <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />
                              <span className="sr-only">, not updating</span>
                            </span>
                          )
                        : null}
                      {subscription.unreadCount > 0
                        ? (
                            <Badge variant="secondary" className="ml-auto shrink-0 tabular-nums">
                              {subscription.unreadCount}
                              <span className="sr-only"> unread</span>
                            </Badge>
                          )
                        : null}
                    </NavLink>
                  ))}
                  {subscriptionsLoaded && !subscriptions.length
                    ? (
                        <Link className="block rounded-lg px-3 py-2 text-sm text-sidebar-foreground outline-ring hover:text-foreground focus-visible:outline-2" to="/feeds#add">
                          No feeds yet. Add your first one.
                        </Link>
                      )
                    : null}
                </nav>
              </ScrollArea>
            </div>

            <div className="flex flex-col gap-1">
              <Separator className="mb-2 bg-sidebar-border" />
              <SidebarLink icon={Rss} to="/feeds">Manage feeds</SidebarLink>
              <SidebarLink icon={Settings} to="/settings">Settings</SidebarLink>
              <Button
                className="w-full justify-start gap-3 px-3 font-normal text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                onClick={() => setShortcutsOpen(true)}
                variant="ghost"
              >
                <Keyboard className="h-4 w-4" />
                Keyboard shortcuts
                <kbd className="ml-auto rounded border border-sidebar-border px-1.5 font-mono text-xs max-xl:hidden">?</kbd>
              </Button>
              <Button
                className="w-full justify-start gap-3 px-3 font-normal text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                onClick={onLogout}
                variant="ghost"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </Button>
            </div>
          </aside>

          <main className="flex h-dvh min-w-0 flex-col overflow-auto p-6 outline-none" id="main-content" tabIndex={-1}>
            {topNotice}
            {offlineNotice}
            {/* Both shells stay mounted for layout, but the route tree renders
                once: rendering it in both ran every reader query and effect twice. */}
            {isDesktop ? children : null}
          </main>
        </div>

        <div className="lg:hidden">
          <header
            className="fixed inset-x-0 top-0 z-40 flex h-[var(--mobile-header-height)] items-end border-b border-border/80 bg-background/95 backdrop-blur"
            hidden={isReading}
          >
            <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 px-4 md:px-8">
              <Rss aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              <h1 className="truncate text-lg font-semibold text-foreground">{pageTitle}</h1>
              {pageUnreadCount > 0
                ? <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-muted-foreground">{`${pageUnreadCount} unread`}</span>
                : null}
              <div className="-mr-2.5 ml-auto flex shrink-0 items-center" ref={setHeaderSlot} />
            </div>
          </header>

          <main className="mx-auto max-w-3xl px-4 pb-[calc(var(--mobile-nav-height)+1.5rem)] pt-[calc(var(--mobile-header-height)+1rem)] md:px-8 md:pt-[calc(var(--mobile-header-height)+1.5rem)]">
            <div inert={isReading}>
              {topNotice}
              {offlineNotice}
            </div>
            {isDesktop ? null : children}
          </main>

          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-40 h-[var(--mobile-nav-height)] border-t border-border/80 bg-background/95 px-3 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur"
            hidden={isReading}
          >
            <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
              <MobileNavLink icon={Inbox} to="/">All</MobileNavLink>
              <MobileNavLink icon={CalendarDays} to="/today">Today</MobileNavLink>
              <MobileNavLink icon={ListFilter} to="/unread">Unread</MobileNavLink>
              <MobileNavLink active={pathname === "/subscriptions" || pathname.startsWith("/feeds")} icon={Rss} to="/subscriptions">Feeds</MobileNavLink>
              <MobileNavLink icon={Settings} to="/settings">Settings</MobileNavLink>
            </div>
          </nav>
        </div>

        <ShortcutsDialog onClose={() => setShortcutsOpen(false)} open={shortcutsOpen} />
      </div>
    </HeaderSlotContext>
  );
}
