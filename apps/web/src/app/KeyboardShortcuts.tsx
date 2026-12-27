import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { setKeyboardShortcutsEnabled, useKeyboardShortcutsEnabled } from "./hooks";

const KEYBOARD_SHORTCUTS: [keys: string[], description: string][] = [
  [
    ["j"],
    "Next article",
  ],
  [
    ["k"],
    "Previous article",
  ],
  [
    ["m"],
    "Mark read or unread",
  ],
  [
    ["o"],
    "Open the original post",
  ],
  [
    ["Space"],
    "Scroll down the article",
  ],
  [
    ["Shift", "A"],
    "Mark all as read (press twice)",
  ],
  [
    ["Esc"],
    "Close the article",
  ],
  [
    ["?"],
    "Show this list",
  ],
];

export function KeyboardShortcutsToggle() {
  const enabled = useKeyboardShortcutsEnabled();

  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        checked={enabled}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        onChange={event => setKeyboardShortcutsEnabled(event.target.checked)}
        type="checkbox"
      />
      <span className="space-y-1">
        <span className="block font-medium text-foreground">Single-key shortcuts</span>
        <span className="block text-muted-foreground">
          Turn off if you use voice control or a screen reader and keys trigger actions by accident. Esc always closes an article.
        </span>
      </span>
    </label>
  );
}

export function ShortcutsDialog({
  onClose,
  open,
}: {
  onClose: () => void;
  open: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog)
      return;

    if (open && !dialog.open)
      dialog.showModal();
    else if (!open && dialog.open)
      dialog.close();
  }, [open]);

  return (
    <dialog
      aria-labelledby="shortcuts-title"
      className="sheet-dialog m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-card-foreground backdrop:bg-background/80"
      onClick={(event) => {
        if (event.target === event.currentTarget)
          onClose();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className="flex items-center justify-between border-b border-border py-3 pl-5 pr-3">
        <h2 className="font-semibold" id="shortcuts-title">Keyboard shortcuts</h2>
        <Button aria-label="Close" onClick={onClose} size="icon" variant="ghost">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3 px-5 py-4 text-sm">
        {KEYBOARD_SHORTCUTS.map(([keys, description]) => (
          <div className="contents" key={description}>
            <dt className="flex gap-1">
              {keys.map(key => (
                <kbd
                  className="min-w-6 rounded border border-border bg-secondary px-1.5 py-0.5 text-center font-mono text-xs text-secondary-foreground"
                  key={key}
                >
                  {key}
                </kbd>
              ))}
            </dt>
            <dd className="text-muted-foreground">{description}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-border px-5 py-3">
        <KeyboardShortcutsToggle />
      </div>
    </dialog>
  );
}
