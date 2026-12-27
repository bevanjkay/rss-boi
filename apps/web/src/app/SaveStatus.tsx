import type { ReadingPreferences } from "@rss-boi/shared";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-context";

/** Whether the last change was saved, shown beside the controls that made it. `only` limits it to those preferences. */
export function SaveStatus({ className, only }: { className?: string; only?: readonly (keyof ReadingPreferences)[] }) {
  const { lastChanged, saveState } = useAppearance();
  const isRelevant = !only || lastChanged.some(name => only.includes(name));
  const message = {
    error: "Not saved yet.",
    idle: "",
    saved: "Saved to your account.",
    saving: "Saving...",
  }[saveState];

  return (
    <p
      aria-live="polite"
      className={cn(
        "min-h-4 text-xs",
        saveState === "error"
          ? "text-warning"
          : "text-muted-foreground",
        className,
      )}
    >
      {isRelevant ? message : ""}
    </p>
  );
}
