"use client";

import { useEffect, useState } from "react";
import type { ListType } from "@/lib/list-types";

/** `icon` is the one chosen under Rediger (as in the menu). */
export type ListCount = { id: string; name: string; type: ListType; icon: string; openCount: number };
export type ShoppingPreview = ListCount & { preview: { id: string; text: string; emoji: string | null }[] };
export type PlanPreview = ListCount & { eventDate: string; preview: { id: string; text: string; responsible: string[] }[] };
type Overview = { lists: ListCount[]; shopping: ShoppingPreview[]; plans: PlanPreview[] };

/** How often the lists are asked for again while the page is on screen. */
const POLL_MS = 10_000;

/**
 * The lists as they are now: starts with what the page was rendered with (maybe minutes old,
 * from the browser's cache), then asks the server at once, every ten seconds while on screen,
 * and when the app comes back. Like the list page itself, so other phones' changes show at once.
 */
export function useLiveLists<K extends keyof Overview>(key: K, initial: Overview[K]): Overview[K] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/lists/overview", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as Overview;
        if (active) setValue(data[key]);
      } catch {
        // Offline: keep what is shown and try again on the next tick.
      }
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      timer = setInterval(load, POLL_MS);
    };
    function onVisibility() {
      if (document.visibilityState === "visible") {
        void load();
        start();
      } else clearInterval(timer);
    }
    void load();
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key]);
  return value;
}
