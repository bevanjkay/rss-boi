import { ApiError } from "@/lib/api";

/** What went wrong and what to do about it, without status codes or browser wording. */
export function getErrorMessage(error: unknown) {
  if (!navigator.onLine)
    return "You're offline. Reconnect and try again.";

  if (error instanceof ApiError) {
    return error.status >= 500
      ? "The server had a problem. Try again in a moment."
      : error.message;
  }

  // `fetch` rejects with a TypeError when nothing answers.
  if (error instanceof TypeError)
    return "The server can't be reached. Try again in a moment.";

  return "Something went wrong. Try again.";
}
