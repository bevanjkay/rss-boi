import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatusNotice({
  body,
  className,
  icon: Icon = AlertCircle,
  title,
}: {
  body: string;
  className?: string;
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border border-border bg-card/70 px-4 py-3 text-sm", className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 space-y-1 break-words">
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-muted-foreground">{body}</p>
      </div>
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
          ? <Icon className="h-8 w-8 text-muted-foreground/60" />
          : null}
      <div className="max-w-xs space-y-1">
        <h3 className="font-semibold text-foreground">{title}</h3>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      {action
        ? <div className="mt-1">{action}</div>
        : null}
    </div>
  );
}

export function PageHeader({
  actions,
  description,
  title,
}: {
  actions?: React.ReactNode;
  description?: string | null | undefined;
  title: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-1 break-words">
        <h1 className="hidden text-2xl font-semibold tracking-tight lg:block">{title}</h1>
        {description
          ? <p className="text-sm text-muted-foreground">{description}</p>
          : null}
      </div>
      {actions
        ? <div className="flex flex-wrap items-center gap-2">{actions}</div>
        : null}
    </div>
  );
}

export function FormError({ error }: { error: Error | null }) {
  if (!error)
    return null;

  return (
    <div className="flex items-start gap-2 text-sm text-destructive" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 break-words">{error.message}</span>
    </div>
  );
}
