import type { ToastAction, ToastTone } from "./toast-context";
import { AlertCircle, Check, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ToastContext } from "./toast-context";

interface Toast {
  action: ToastAction | undefined;
  id: number;
  message: string;
  tone: ToastTone;
}

const TOAST_DURATION_MS = 5000;
const ACTION_TOAST_DURATION_MS = 10_000;

function ToastItem({
  onDismiss,
  toast,
}: {
  onDismiss: (id: number) => void;
  toast: Toast;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isPaused = isHovered || hasFocus;

  // Errors stay until dismissed; confirmations pause while hovered or focused.
  useEffect(() => {
    if (toast.tone === "error" || isPaused)
      return;

    const duration = toast.action
      ? ACTION_TOAST_DURATION_MS
      : TOAST_DURATION_MS;
    const timeout = window.setTimeout(onDismiss, duration, toast.id);
    return () => window.clearTimeout(timeout);
  }, [
    isPaused,
    onDismiss,
    toast.action,
    toast.id,
    toast.tone,
  ]);

  return (
    <div
      className={cn(
        "toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border bg-secondary py-2.5 pl-4 pr-2 text-sm text-secondary-foreground",
        toast.tone === "error"
          ? "border-destructive/60"
          : "border-border",
      )}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setHasFocus(false);
      }}
      onFocus={() => setHasFocus(true)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {toast.tone === "error"
        ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        : <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
      <p className="min-w-0 flex-1 break-words py-px">{toast.message}</p>
      {toast.action
        ? (
            <Button
              className="-my-1.5 text-primary-text hover:text-primary-text touch:-my-3"
              onClick={() => {
                toast.action?.onClick();
                onDismiss(toast.id);
              }}
              size="sm"
              variant="ghost"
            >
              {toast.action.label}
            </Button>
          )
        : null}
      <button
        aria-label="Dismiss"
        className="-my-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch:-my-3 touch:p-3.5"
        onClick={() => onDismiss(toast.id)}
        type="button"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextIdRef = useRef(0);
  const dismissToast = useCallback((id: number) => {
    setToasts(current => current.filter(toast => toast.id !== id));
  }, []);
  const showToast = useCallback((message: string, tone: ToastTone = "default", action?: ToastAction) => {
    nextIdRef.current += 1;
    const id = nextIdRef.current;

    // The same message again replaces the first, so a failing server can't
    // stack them up. One with an action stays: each undoes something different.
    setToasts(current => [
      ...current.filter(toast => toast.action || toast.message !== message).slice(-2),
      {
        action,
        id,
        message,
        tone,
      },
    ]);

    return () => dismissToast(id);
  }, [dismissToast]);

  return (
    <ToastContext value={showToast}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--mobile-nav-height)+0.75rem)] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:px-6"
        role="status"
      >
        {toasts.map(toast => <ToastItem key={toast.id} onDismiss={dismissToast} toast={toast} />)}
      </div>
    </ToastContext>
  );
}
