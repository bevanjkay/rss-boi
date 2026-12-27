import type { AuthSession } from "@rss-boi/shared";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./app/App";
import { AppearanceProvider } from "./app/AppearanceProvider";
import { ApiError } from "./lib/api";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/literata/opsz.css";
import "./styles/global.css";

const RELOADED_KEY = "rss-boi:reloaded-for-update";

// After an update the server no longer has the old page chunks this tab asks
// for. Reload once to pick up the new ones, but never in a loop.
window.addEventListener("vite:preloadError", (event) => {
  try {
    const reloadedAt = Number(window.sessionStorage.getItem(RELOADED_KEY));

    if (Date.now() - reloadedAt < 60_000)
      return;

    window.sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  }
  catch {}
});

let queryClient: QueryClient;

function handleUnauthorized(error: unknown) {
  if (error instanceof ApiError && error.status === 401)
    queryClient.setQueryData<AuthSession>(["session"], { user: null });
}

queryClient = new QueryClient({
  mutationCache: new MutationCache({ onError: handleUnauthorized }),
  queryCache: new QueryCache({ onError: handleUnauthorized }),
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppearanceProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AppearanceProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
