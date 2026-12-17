import { RefreshIfStale } from "@/components/refresh-if-stale";

/** Put on a page so it is fetched again when the app comes back to the screen after a while. */
export function Fresh() {
  return <RefreshIfStale />;
}
