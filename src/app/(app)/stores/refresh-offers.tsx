"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { refreshStaleOffers } from "./actions";

/** Asks for offers older than 12 hours once the page shows, and shows new ones when they come. */
export function RefreshOffers() {
  const router = useRouter();
  useEffect(() => {
    refreshStaleOffers()
      .then((fetched) => {
        if (fetched) router.refresh();
      })
      .catch(() => {});
  }, [router]);
  return null;
}
