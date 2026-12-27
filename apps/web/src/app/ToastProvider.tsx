import type { ToastTone } from "./toast-context";
import { AlertCircle, Check, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { ToastContext } from "./toast-context";

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

function ToastItem({
  onDismiss,
  toast,
}: {
  onDismiss: (id: number) => void;
  toast: Toast;
}) {
  const [isPaused, setIsPaused] = useState(false);

  // Errors stay until dismissed; confirmations pause while hovered or focused.
  useEffect(() => {
    if (toast.tone === "error" || isPaused)
      return;

    const timeout = window.setTimeout(onDismiss, 5000, toast.id);
    return () => window.clearTimeout(timeout);
  }, [
    isPaused,
    onDismiss,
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
          setIsPaused(false);
      }}
      onFocus={() => setIsPaused(true)}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {toast.tone === "error"
        ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        : <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
      <p className="min-w-0 flex-1 break-words py-px">{toast.message}</p>
      <button
        aria-label="Dismiss"
        className="-my-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:-my-2 max-lg:p-2.5"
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
  const showToast = useCallback((message: string, tone: ToastTone = "default") => {
    nextIdRef.current += 1;
    const id = nextIdRef.current;

    setToasts(current => [
      ...current.slice(-2),
      { id, message, tone },
    ]);
  }, []);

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
