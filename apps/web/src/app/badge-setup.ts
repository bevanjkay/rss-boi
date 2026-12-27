import { useCallback, useEffect, useMemo, useState } from "react";
import { readCachedJson, writeCachedJson } from "./storage";

const STANDALONE_DISPLAY_MODE_QUERY = "(display-mode: standalone)";
const DISMISSED_KEY = "rss-boi:dismissed-badge-notices";

type BadgePermissionState = NotificationPermission | "unsupported";
type BadgeSetupStep = "blocked" | "enable" | "install" | "unavailable";

export interface BadgeSetup {
  enable: () => void;
  hasFailed: boolean;
  isPending: boolean;
  step: BadgeSetupStep;
}

function supportsNotificationPermission() {
  return typeof Notification !== "undefined" && typeof Notification.requestPermission === "function";
}

function getNotificationPermission(): BadgePermissionState {
  if (!supportsNotificationPermission())
    return "unsupported";

  return Notification.permission;
}

// iPadOS Safari introduces itself as a Mac, so touch support tells them apart.
function isAppleMobileDevice() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function getAppleDeviceName() {
  return /iPhone|iPod/i.test(navigator.userAgent)
    ? "iPhone"
    : "iPad";
}

function isStandaloneWebApp() {
  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY).matches || standaloneNavigator.standalone === true;
}

function getStep(permission: BadgePermissionState, isStandalone: boolean): BadgeSetupStep | null {
  if (!isStandalone)
    return "install";

  if (!("setAppBadge" in navigator) || permission === "unsupported")
    return "unavailable";

  if (permission === "granted")
    return null;

  return permission === "denied"
    ? "blocked"
    : "enable";
}

/** Keeps the app icon's badge at `unreadCount`, and works out what is left to set up for it on iPhone and iPad. */
export function useAppBadge(unreadCount: number) {
  const [permission, setPermission] = useState(getNotificationPermission);
  const [isStandalone, setIsStandalone] = useState(isStandaloneWebApp);
  const [isPending, setIsPending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [dismissed, setDismissed] = useState(() => readCachedJson<BadgeSetupStep[]>(DISMISSED_KEY) ?? []);
  const isAppleMobile = useMemo(isAppleMobileDevice, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY);
    const sync = () => {
      setPermission(getNotificationPermission());
      setIsStandalone(isStandaloneWebApp());
    };

    mediaQuery.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);

    return () => {
      mediaQuery.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    if (!("setAppBadge" in navigator))
      return;

    if (unreadCount > 0)
      navigator.setAppBadge(unreadCount);
    else
      navigator.clearAppBadge();
  }, [unreadCount, permission, isStandalone]);

  const enable = useCallback(async () => {
    setHasFailed(false);
    setIsPending(true);

    try {
      setPermission(await Notification.requestPermission());
    }
    catch {
      setHasFailed(true);
    }
    finally {
      setIsPending(false);
    }
  }, []);

  const step = isAppleMobile
    ? getStep(permission, isStandalone)
    : null;
  const setup: BadgeSetup | null = step && {
    enable: () => void enable(),
    hasFailed,
    isPending,
    step,
  };
  const dismiss = useCallback(() => {
    if (!step)
      return;

    const next = [...dismissed, step];
    setDismissed(next);
    writeCachedJson(DISMISSED_KEY, next);
  }, [dismissed, step]);

  return {
    dismiss,
    setup,
    // Offered once. What can't be acted on here, or was turned down, waits in Settings.
    shouldOffer: (step === "install" || step === "enable") && !dismissed.includes(step),
  };
}
