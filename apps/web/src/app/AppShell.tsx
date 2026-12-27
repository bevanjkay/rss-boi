import type { SubscriptionDto } from "@rss-boi/shared";
import { CalendarDays, Inbox, Keyboard, ListFilter, LogOut, Rss, Settings, WifiOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-context";
import { StatusNotice } from "./common";
import { isEditableTarget } from "./dom";
import { getFeedLabel, sortSubscriptions } from "./feeds";
import { useIsDesktop, useKeyboardShortcutsEnabled, useOnlineStatus } from "./hooks";
import { ShortcutsDialog } from "./KeyboardShortcuts";

function getCurrentPageTitle(pathname: string, subscriptions: SubscriptionDto[]) {
  if (pathname.startsWith("/feeds/")) {
    const feedId = pathname.replace("/feeds/", "");
    const subscription = subscriptions.find(item => item.feed.id === feedId);
    return subscription
      ? getFeedLabel(subscription)
      : "Feed";
  }

  if (pathname === "/today")
    return "Today";

  if (pathname === "/unread")
    return "Unread";

  if (pathname === "/subscriptions")
    return "Feeds";

  if (pathname === "/feeds")
    return "Manage feeds";

  if (pathname === "/settings")
    return "Settings";

  return "All entries";
}

function SidebarLink({
  children,
  end,
  icon: Icon,
  to,
}: {
  children: React.ReactNode;
  end?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
}) {
  return (
    <NavLink
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      end={end ?? false}
      to={to}
    >
      <Icon className="h-4 w-4" />
      {children}
    </NavLink>
  );
}

function MobileNavLink({
  active,
  children,
  end,
  icon: Icon,
  to,
}: {
  active?: boolean;
  children: React.ReactNode;
  end?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
}) {
  return (
    <NavLink
      aria-current={active ? "page" : undefined}
      className={({ isActive }) =>
        cn(
          "flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-xs font-medium transition-colors md:flex-row md:gap-2 md:py-3 md:text-sm",
          active ?? isActive
            ? "bg-primary/15 text-primary-text"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      end={end ?? false}
      to={to}
    >
      <Icon className="h-4 w-4" />
      {children}
    </NavLink>
  );
}

export function AppShell({
  children,
  onLogout,
  subscriptions,
  topNotice,
  unreadCount,
}: {
  children: React.ReactNode;
  onLogout: () => void;
  subscriptions: SubscriptionDto[];
  topNotice?: React.ReactNode;
  unreadCount: number;
}) {
  const { pathname } = useLocation();
  const isOnline = useOnlineStatus();
  const isDesktop = useIsDesktop();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsEnabled = useKeyboardShortcutsEnabled();
  const { preferences: { feedSort } } = useAppearance();
  const sortedSubscriptions = useMemo(() => sortSubscriptions(subscriptions, feedSort), [subscriptions, feedSort]);
  const currentPageTitle = useMemo(() => getCurrentPageTitle(pathname, subscriptions), [pathname, subscriptions]);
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
      : ""}${currentPageTitle} · RSS Boi`;
  }, [currentPageTitle, unreadCount]);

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
    <div className="min-h-screen bg-background">
      <div className="hidden min-h-screen lg:grid lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]">
        <a
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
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
            <SidebarLink end icon={Inbox} to="/">All entries</SidebarLink>
            <SidebarLink icon={CalendarDays} to="/today">Today</SidebarLink>
            <SidebarLink icon={ListFilter} to="/unread">Unread</SidebarLink>
          </nav>

          <Separator className="my-2 bg-sidebar-border" />

          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <h2 className="px-3 text-xs font-medium text-sidebar-foreground">
              Subscriptions
            </h2>
            <ScrollArea className="min-h-0 flex-1">
              <nav aria-label="Subscriptions" className="flex flex-col gap-0.5">
                {sortedSubscriptions.length
                  ? sortedSubscriptions.map(subscription => (
                      <NavLink
                        key={subscription.id}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                            isActive
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                          )}
                        to={`/feeds/${subscription.feed.id}`}
                      >
                        <span className="min-w-0 truncate">{getFeedLabel(subscription)}</span>
                        {subscription.unreadCount > 0
                          ? (
                              <Badge variant="secondary" className="ml-auto shrink-0 tabular-nums">
                                {subscription.unreadCount}
                              </Badge>
                            )
                          : null}
                      </NavLink>
                    ))
                  : (
                      <Link className="block px-3 py-2 text-sm text-sidebar-foreground hover:text-foreground" to="/feeds">
                        No feeds yet. Add one on the Feeds page.
                      </Link>
                    )}
              </nav>
            </ScrollArea>
          </div>

          <div className="flex flex-col gap-1">
            <Separator className="mb-2 bg-sidebar-border" />
            <SidebarLink icon={Rss} to="/feeds">Feeds</SidebarLink>
            <SidebarLink icon={Settings} to="/settings">Settings</SidebarLink>
            <Button
              className="w-full justify-start gap-3 px-3 font-normal text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              onClick={() => setShortcutsOpen(true)}
              variant="ghost"
            >
              <Keyboard className="h-4 w-4" />
              Keyboard shortcuts
              <kbd className="ml-auto rounded border border-sidebar-border px-1.5 font-mono text-xs">?</kbd>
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

        <main className="flex h-dvh min-w-0 flex-col overflow-auto p-6" id="main-content" tabIndex={-1}>
          {topNotice}
          {offlineNotice}
          {/* Both shells stay mounted for layout, but the route tree renders
              once: rendering it in both ran every reader query and effect twice. */}
          {isDesktop ? children : null}
        </main>
      </div>

      <div className="lg:hidden">
        <header className="fixed inset-x-0 top-0 z-40 flex h-[var(--mobile-header-height)] items-end border-b border-border/80 bg-background/95 px-4 pb-3 backdrop-blur md:px-0">
          <div className="mx-auto flex w-full min-w-0 max-w-3xl items-center gap-2 md:px-8">
            <Rss aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
            <h1 className="truncate text-lg font-semibold text-foreground">{currentPageTitle}</h1>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 pb-[calc(var(--mobile-nav-height)+1.5rem)] pt-[calc(var(--mobile-header-height)+1rem)] md:px-8 md:pt-[calc(var(--mobile-header-height)+1.5rem)]">
          {topNotice}
          {offlineNotice}
          {isDesktop ? null : children}
        </main>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 h-[var(--mobile-nav-height)] border-t border-border/80 bg-background/95 px-3 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
            <MobileNavLink end icon={Inbox} to="/">All</MobileNavLink>
            <MobileNavLink icon={CalendarDays} to="/today">Today</MobileNavLink>
            <MobileNavLink icon={ListFilter} to="/unread">Unread</MobileNavLink>
            <MobileNavLink active={pathname === "/subscriptions" || pathname.startsWith("/feeds/")} icon={Rss} to="/subscriptions">Feeds</MobileNavLink>
            <MobileNavLink active={pathname === "/settings" || pathname === "/feeds"} icon={Settings} to="/settings">Settings</MobileNavLink>
          </div>
        </nav>
      </div>

      <ShortcutsDialog onClose={() => setShortcutsOpen(false)} open={shortcutsOpen} />
    </div>
  );
}
