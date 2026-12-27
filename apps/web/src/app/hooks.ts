import { useEffect, useState, useSyncExternalStore } from "react";
import { readCachedJson, writeCachedJson } from "./storage";

// Keep in step with `--breakpoint-lg` in global.css.
const DESKTOP_MEDIA_QUERY = "(min-width: 70rem)";

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined"
    ? true
    : navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => typeof window === "undefined"
    ? false
    : window.matchMedia(DESKTOP_MEDIA_QUERY).matches);

  useEffect(() => {
    const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const handleChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);

    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  return isDesktop;
}

const KEYBOARD_SHORTCUTS_KEY = "rss-boi:keyboard-shortcuts";

const keyboardShortcutListeners = new Set<() => void>();

function getKeyboardShortcutsEnabled() {
  return readCachedJson<boolean>(KEYBOARD_SHORTCUTS_KEY) ?? true;
}

export function setKeyboardShortcutsEnabled(enabled: boolean) {
  writeCachedJson(KEYBOARD_SHORTCUTS_KEY, enabled);
  keyboardShortcutListeners.forEach(listener => listener());
}

function subscribeToKeyboardShortcuts(listener: () => void) {
  keyboardShortcutListeners.add(listener);
  return () => {
    keyboardShortcutListeners.delete(listener);
  };
}

// Single-character shortcuts must be switchable off (WCAG 2.1.4) so speech
// input and screen-reader users don't trigger them by accident.
export function useKeyboardShortcutsEnabled() {
  return useSyncExternalStore(subscribeToKeyboardShortcuts, getKeyboardShortcutsEnabled);
}
