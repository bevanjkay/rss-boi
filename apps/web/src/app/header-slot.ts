import { createContext } from "react";

/** Where the touch layout's title bar shows a page's main action. */
export const HeaderSlotContext = createContext<HTMLElement | null>(null);
