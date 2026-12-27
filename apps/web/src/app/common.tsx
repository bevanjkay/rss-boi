import { AlertCircle, RefreshCw, WifiOff } from "lucide-react";
import { use } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "./errors";
import { HeaderSlotContext } from "./header-slot";
import { useIsDesktop, useOnlineStatus } from "./hooks";

export function StatusNotice({
  action,
  body,
  className,
  icon: Icon = AlertCircle,
  role,
  title,
}: {
  action?: React.ReactNode;
  body: string;
  className?: string | undefined;
  icon?: React.ComponentType<{ className?: string }>;
  role?: "alert" | undefined;
  title: string;
}) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 px-4 py-3 text-sm", className)}
      role={role}
    >
      <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 space-y-1 break-words">
          <p className="font-medium text-foreground">{title}</p>
          <p className="text-muted-foreground">{body}</p>
        </div>
      </div>
      {action
        ? <div className="flex shrink-0 flex-wrap items-center gap-2 pl-7 sm:pl-0">{action}</div>
        : null}
    </div>
  );
}

export function LoadError({
  className,
  error,
  onRetry,
  title,
}: {
  className?: string;
  error: unknown;
  onRetry: () => void;
  title: string;
}) {
  const isOnline = useOnlineStatus();

  return (
    <StatusNotice
      action={(
        <Button onClick={onRetry} size="sm" variant="outline">
          <RefreshCw className="h-4 w-4" />
          Try again
        </Button>
      )}
      body={getErrorMessage(error)}
      className={className}
      icon={isOnline ? AlertCircle : WifiOff}
      role="alert"
      title={title}
    />
  );
}

export function LoadingNotice({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground", className)} role="status">
      <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
      <span>{children}</span>
    </div>
  );
}

export function BoiTile({ className, size }: { className?: string; size: number }) {
  return (
    <img
      alt=""
      className={cn("rounded-[22%] shadow-lg shadow-black/30", className)}
      height={size}
      src="/boi.webp"
      width={size}
    />
  );
}

export function EmptyState({
  action,
  body,
  icon: Icon,
  showBoi,
  title,
}: {
  action?: React.ReactNode;
  body: string;
  icon?: React.ComponentType<{ className?: string }>;
  showBoi?: boolean;
  title: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      {showBoi
        ? <BoiTile className="boi-settle mb-1" size={88} />
        : Icon
          ? <Icon className="h-8 w-8 text-muted-foreground" />
          : null}
      <div className="max-w-xs space-y-1">
        <h2 className="font-semibold text-foreground">{title}</h2>
        <p className="text-balance text-sm text-muted-foreground">{body}</p>
      </div>
      {action
        ? <div className="mt-1">{action}</div>
        : null}
    </div>
  );
}

/**
 * A page's title, description and actions. The touch layout already shows the
 * title in its header bar, so `mainAction` joins it there instead of pushing
 * the content down.
 */
export function PageHeader({
  actions,
  badge,
  description,
  mainAction,
  title,
}: {
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  description?: string | null | undefined;
  mainAction?: React.ReactNode;
  title: string;
}) {
  const isDesktop = useIsDesktop();
  const headerSlot = use(HeaderSlotContext);
  const hasRow = isDesktop || !!actions || !!description;

  return (
    <>
      {!isDesktop && mainAction && headerSlot
        ? createPortal(mainAction, headerSlot)
        : null}
      {hasRow
        ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              {isDesktop || description
                ? (
                    <div className="min-w-0 space-y-1 break-words">
                      <h1 className="hidden text-2xl font-semibold tracking-tight lg:block">{title}</h1>
                      {description
                        ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                              {badge}
                              <p>{description}</p>
                            </div>
                          )
                        : null}
                    </div>
                  )
                : null}
              {actions || (isDesktop && mainAction)
                ? (
                    <div className="flex flex-wrap items-center gap-2 sm:ml-auto sm:shrink-0 sm:flex-nowrap">
                      {isDesktop ? mainAction : null}
                      {actions}
                    </div>
                  )
                : null}
            </div>
          )
        : null}
    </>
  );
}

export function FormError({ error }: { error: unknown }) {
  if (!error)
    return null;

  return (
    <div className="flex items-start gap-2 text-sm text-destructive" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 break-words">{getErrorMessage(error)}</span>
    </div>
  );
}
