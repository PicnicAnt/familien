"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Away from the app at least this long, the page is fetched again on return. */
const AWAY_MS = 30_000;

/**
 * Pages are kept in the browser (staleTimes in next.config.ts), so going back to one shows it
 * at once, as it was; after three minutes it is fetched again on the way in. Changes made here
 * clear that cache themselves (the server actions revalidate their tags).
 *
 * This only fetches the page again when the app comes back to the screen after a while, so
 * changes made on another phone show up. Not on every page change: router.refresh() throws
 * away every page the browser keeps, which made going back to a page load it again.
 */
export function RefreshIfStale() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt: number | null = null;
    function change() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) router.refresh();
      hiddenAt = null;
    }
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, [router]);
  return null;
}
