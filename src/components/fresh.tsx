import { RefreshIfStale } from "@/components/refresh-if-stale";

/** Put on a page so a copy shown from the browser's cache or a prefetch refreshes itself. */
export function Fresh() {
  return <RefreshIfStale />;
}
