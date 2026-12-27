const dateTimeFormat = new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short" });

const shortDateFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short" });

const shortDateWithYearFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function formatDate(value: string | null) {
  if (!value)
    return "Not published";

  return dateTimeFormat.format(new Date(value));
}

const relativeTimeFormat = new Intl.RelativeTimeFormat("en-AU", { numeric: "auto" });

const RELATIVE_TIME_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

export function formatRelativeTime(value: string) {
  const elapsedSeconds = (new Date(value).getTime() - Date.now()) / 1000;

  for (const [unit, seconds] of RELATIVE_TIME_UNITS) {
    if (Math.abs(elapsedSeconds) >= seconds)
      return relativeTimeFormat.format(Math.round(elapsedSeconds / seconds), unit);
  }

  return "just now";
}

export function formatListDate(value: string | null) {
  if (!value)
    return "Undated";

  const date = new Date(value);
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));

  if (elapsedMinutes < 1)
    return "now";

  if (elapsedMinutes < 60)
    return `${elapsedMinutes}m`;

  if (elapsedMinutes < 24 * 60)
    return `${Math.floor(elapsedMinutes / 60)}h`;

  if (elapsedMinutes < 7 * 24 * 60)
    return `${Math.floor(elapsedMinutes / (24 * 60))}d`;

  return date.getFullYear() === new Date().getFullYear()
    ? shortDateFormat.format(date)
    : shortDateWithYearFormat.format(date);
}

export function formatLastAttemptedFetch(value: string | null) {
  if (!value)
    return "Never fetched";

  return `Last attempted fetch ${formatDate(value)}`;
}

export function formatLastSuccessfulFetch(value: string | null) {
  if (!value)
    return "Never fetched successfully";

  return `Last successful fetch ${formatDate(value)}`;
}

export function formatNextFetch(value: string | null) {
  if (!value)
    return "Not scheduled";

  return `Next fetch ${formatDate(value)}`;
}

export function getTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  return {
    publishedAfter: start.toISOString(),
    publishedBefore: end.toISOString(),
  };
}
