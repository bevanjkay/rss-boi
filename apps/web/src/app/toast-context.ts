import { createContext, use } from "react";

export type ToastTone = "default" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

/** Shows a message and returns a function that takes it away again. */
type ShowToast = (message: string, tone?: ToastTone, action?: ToastAction) => () => void;

export const ToastContext = createContext<ShowToast>(() => () => {});

export function useToast() {
  return use(ToastContext);
}
