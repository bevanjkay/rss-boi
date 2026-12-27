import { createContext, use } from "react";

export type ToastTone = "default" | "error";

export const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {});

export function useToast() {
  return use(ToastContext);
}
