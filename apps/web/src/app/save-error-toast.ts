import { useEffect, useRef } from "react";
import { useAppearance } from "./appearance-context";
import { useToast } from "./toast-context";

/** Reading options change all over the app, so a failed save is reported wherever the reader is. */
export function useSaveErrorToast() {
  const { saveState } = useAppearance();
  const showToast = useToast();
  const dismissRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (saveState === "saved") {
      dismissRef.current?.();
      dismissRef.current = null;
    }
    else if (saveState === "error") {
      dismissRef.current = showToast("Your changes are on this device only for now. They'll save once RSS Boi can reach the server.", "error");
    }
  }, [saveState, showToast]);
}
