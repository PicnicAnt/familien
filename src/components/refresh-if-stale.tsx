"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Render tokens this tab has already shown. */
const seen = new Set<string>();

/**
 * Pages are kept in the browser for a while (staleTimes in next.config.ts), so going back
 * to one shows it at once, as it was. This then fetches it again in the background and
 * swaps in the fresh version without a loading state.
 *
 * Each server render has its own token: the first time a token mounts the page is fresh;
 * mounting it again means it came from the browser's cache.
 */
export function RefreshIfStale({ token }: { token: string }) {
  const router = useRouter();
  useEffect(() => {
    if (seen.has(token)) router.refresh();
    else seen.add(token);
  }, [token, router]);
  return null;
}
