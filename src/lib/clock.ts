import "server-only";
import { cacheLife } from "next/cache";
import { todayIso } from "@/lib/dates";

/**
 * The time for pages, read through a short cache so it can be part of what the menu links
 * prefetch (an uncached clock read would make the page wait for the server on every click).
 * Pages only show the date, so a few minutes' lag is fine.
 */
export async function pageTime(): Promise<string> {
  "use cache";
  cacheLife("minutes");
  return new Date().toISOString();
}

/** Today's date (yyyy-mm-dd) in the family's time zone, from `pageTime`. */
export async function pageToday(): Promise<string> {
  return todayIso(new Date(await pageTime()));
}
