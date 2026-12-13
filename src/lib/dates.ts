/** Servers (e.g. Vercel) run in UTC; always format for the family's time zone. */
export const TIME_ZONE = "Europe/Copenhagen";
export const LOCALE = "da-DK";

const fullDateFormat = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "full",
  timeZone: TIME_ZONE,
});

/** e.g. "søndag den 13. december 2026" */
export function formatFullDate(date: Date): string {
  return fullDateFormat.format(date);
}

const shortDateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

/** e.g. "15. dec." */
export function formatShortDate(date: Date | string): string {
  return shortDateFormat.format(new Date(date));
}

const stampFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/** e.g. "13. dec. 20.33". An absolute time, so server and browser render the same text. */
export function formatStamp(date: Date | string): string {
  return stampFormat.format(new Date(date));
}

const weekdayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

/** e.g. "mandag 14. dec." */
export function formatWeekday(date: Date | string): string {
  return weekdayFormat.format(new Date(date));
}

/** Today's date in Copenhagen as "YYYY-MM-DD". */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

/** Adds days to a "YYYY-MM-DD" date. */
export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
