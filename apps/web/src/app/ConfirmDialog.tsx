import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

/** Asks before something that can't be undone. Mount it to ask; it reports once, then should be unmounted. */
export function ConfirmDialog({
  body,
  confirmLabel,
  onCancel,
  onConfirm,
  title,
}: {
  body: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      aria-describedby={`${id}-body`}
      aria-labelledby={`${id}-title`}
      className="sheet-dialog m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-card-foreground backdrop:bg-background/80"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget)
          onCancel();
      }}
      ref={dialogRef}
      role="alertdialog"
    >
      <h2 className="font-semibold wrap-anywhere" id={`${id}-title`}>{title}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground" id={`${id}-body`}>{body}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button autoFocus onClick={onCancel} variant="outline">Cancel</Button>
        <Button onClick={onConfirm} variant="destructive">{confirmLabel}</Button>
      </div>
    </dialog>
  );
}
