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
