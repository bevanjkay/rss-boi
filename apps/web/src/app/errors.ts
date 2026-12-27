export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error
    ? error.message
    : fallback;
}

export function getQueryErrorMessage(error: unknown, isOnline: boolean) {
  if (error instanceof Error)
    return error.message;

  return isOnline ? "Something went wrong." : "You appear to be offline.";
}
