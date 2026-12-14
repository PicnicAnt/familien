"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/** Whether this tab has shown a page yet: the first one comes fresh from the server. */
let shownOne = false;
/** When each page was last fetched again, so quick back-and-forth doesn't ask every time. */
const refreshedAt = new Map<string, number>();
const MIN_GAP_MS = 10_000;

/**
 * Pages are prefetched and kept in the browser, so a page change shows one at once, as it
 * was then. This fetches it again in the background and swaps in the fresh version without a
 * loading state, so changes made on another phone show up too.
 */
export function RefreshIfStale() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!shownOne) {
      shownOne = true;
      refreshedAt.set(pathname, Date.now());
      return;
    }
    const last = refreshedAt.get(pathname) ?? 0;
    if (Date.now() - last < MIN_GAP_MS) return;
    refreshedAt.set(pathname, Date.now());
    router.refresh();
  }, [pathname, router]);
  return null;
}
