import { ALargeSmall, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { WIDTH_STEPS } from "@/lib/appearance";
import { getAllThemes, getThemeScheme } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-context";
import { SizeOptions, SpacingOptions, ThemeGrid, TypefaceOptions, WidthOptions } from "./appearance-controls";
import { SaveStatus } from "./SaveStatus";

function GoogleFontChoice({ name }: { name: string }) {
  const { preferences, update } = useAppearance();
  const { googleFont } = preferences;

  if (!googleFont)
    return null;

  return (
    <label className="flex cursor-pointer flex-col gap-1 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/10 outline-offset-2 outline-ring has-[:focus-visible]:outline-2">
      <input
        checked={preferences.typeface === "google"}
        className="sr-only"
        name={name}
        onChange={() => update({ typeface: "google" })}
        type="radio"
        value="google"
      />
      <span aria-hidden="true" className="text-xl leading-none text-foreground" style={{ fontFamily: `"${googleFont}"` }}>Ag</span>
      <span className="truncate text-sm text-foreground">{googleFont}</span>
    </label>
  );
}

function ReaderThemes({ inRow }: { inRow: boolean }) {
  const { activeTheme, preferences, systemScheme, update } = useAppearance();

  return (
    <ThemeGrid
      inRow={inRow}
      label="Theme"
      onSelect={(id) => {
        const theme = getAllThemes(preferences.customThemes).find(item => item.id === id);

        // Keep matching the device when the pick suits the current mode; otherwise pin it.
        if (preferences.themeMode === "system" && theme && getThemeScheme(theme) === systemScheme) {
          update(systemScheme === "dark"
            ? { darkTheme: id }
            : { lightTheme: id });
        }
        else {
          update({ theme: id, themeMode: "fixed" });
        }
      }}
      selectedId={activeTheme.id}
      themes={getAllThemes(preferences.customThemes)}
    />
  );
}

const POPOVER_MARGIN = 16;

/** Whether the article has room to spare, so that line width would change anything. */
function hasRoomForWidth(panel: Element) {
  const column = panel.querySelector<HTMLElement>(".reading-column");

  if (!column?.parentElement)
    return false;

  const probe = document.createElement("div");
  probe.className = "reading-column absolute invisible";
  probe.style.width = WIDTH_STEPS[0].value;
  column.parentElement.append(probe);
  const narrowest = probe.offsetWidth;
  probe.remove();

  const { paddingLeft, paddingRight } = getComputedStyle(column);
  return column.parentElement.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight) > narrowest;
}

/** Under the button, but clear of the article's text so the changes can be judged. */
function placePopover(dialog: HTMLDialogElement, button: HTMLElement, panel: Element | null) {
  const { bottom, right } = button.getBoundingClientRect();
  const column = panel?.querySelector(".reading-column");
  const textLeft = column
    ? column.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(column).paddingLeft)
    : right;
  const left = Math.min(right, textLeft - POPOVER_MARGIN) - dialog.offsetWidth;

  dialog.style.left = `${Math.max(POPOVER_MARGIN, left)}px`;
  dialog.style.top = `${bottom + 8}px`;
  dialog.style.maxHeight = `${window.innerHeight - bottom - 8 - POPOVER_MARGIN}px`;
}

/** The "Aa" control in the article toolbar: a popover on desktop, a bottom sheet on phones, a floating panel between. */
export function ReaderOptionsButton({ variant }: { variant: "popover" | "sheet" }) {
  const [open, setOpen] = useState(false);
  const [showWidth, setShowWidth] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isPopover = variant === "popover";

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog)
      return;

    if (open && !dialog.open) {
      dialog.showModal();

      if (isPopover && buttonRef.current)
        placePopover(dialog, buttonRef.current, buttonRef.current.closest("[data-article-panel]"));
    }
    else if (!open && dialog.open) {
      dialog.close();
    }
  }, [isPopover, open]);

  const close = () => setOpen(false);

  return (
    <>
      <Button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Reading options"
        onClick={() => {
          const panel = buttonRef.current?.closest("[data-article-panel]");
          setShowWidth(!!panel && hasRoomForWidth(panel));
          setOpen(true);
        }}
        ref={buttonRef}
        size="icon"
        title="Reading options"
        variant="ghost"
      >
        <ALargeSmall />
      </Button>

      <dialog
        aria-labelledby="reader-options-title"
        className={cn(
          "sheet-dialog fixed m-0 overflow-y-auto border border-border bg-card p-0 text-card-foreground shadow-2xl shadow-black/30 backdrop:bg-transparent",
          isPopover
            ? "right-auto w-[22rem] rounded-xl"
            : "reader-sheet inset-x-0 bottom-0 top-auto max-h-[60dvh] w-full max-w-none rounded-t-2xl pb-[env(safe-area-inset-bottom)] md:bottom-[calc(env(safe-area-inset-bottom)+3.75rem)] md:left-auto md:right-[max(1.5rem,calc((100vw-48rem)/2+1.5rem))] md:max-h-[75dvh] md:w-[24rem] md:rounded-2xl md:pb-0",
        )}
        onClick={(event) => {
          if (event.target === event.currentTarget)
            close();
        }}
        onClose={close}
        ref={dialogRef}
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-card py-1 pl-4 pr-1">
          <h2 className="text-sm font-semibold" id="reader-options-title">Reading options</h2>
          <Link className="ml-auto rounded-md px-2 py-1.5 text-sm text-primary-text underline-offset-4 hover:underline touch:py-3" onClick={close} to="/settings">
            All options
          </Link>
          <Button aria-label="Close" onClick={close} size="icon" variant="ghost">
            <X />
          </Button>
        </div>
        <div className="grid gap-4 p-4">
          <SizeOptions />
          <SpacingOptions />
          {showWidth
            ? <WidthOptions />
            : null}
          <TypefaceOptions compact renderExtra={name => <GoogleFontChoice name={name} />} />
          <ReaderThemes inRow={!isPopover} />
          <SaveStatus className="max-md:sr-only" />
        </div>
      </dialog>
    </>
  );
}
