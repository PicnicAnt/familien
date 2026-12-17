"use client";

import { useSyncExternalStore } from "react";
import { servingsLabel } from "@/lib/servings";
import { strings } from "@/lib/strings";

const t = strings.recipes;
const CHANGE_EVENT = "familien:servings";
const MAX = 30;

function storageKey(dish: string) {
  return `familien:servings:${dish.trim().toLocaleLowerCase("da-DK")}`;
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * How many to cook the dish for: the recipe's own number until changed. The choice is kept
 * on this device per dish, so the recipe page and "Lav mad" agree.
 */
export function useServings(dish: string, base: number | null): [number | null, (count: number) => void] {
  const key = storageKey(dish);
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  const chosen = stored ? Number(stored) : NaN;
  const count = base === null ? null : Number.isInteger(chosen) && chosen > 0 ? chosen : base;

  function set(next: number) {
    if (base === null) return;
    const clamped = Math.min(MAX, Math.max(1, next));
    try {
      if (clamped === base) localStorage.removeItem(key);
      else localStorage.setItem(key, String(clamped));
    } catch {
      // Storage full or blocked: the number just doesn't stick.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return [count, set];
}

/** − 6 personer +, with the recipe's own number under it when changed. */
export function ServingsStepper({
  count,
  base,
  onChange,
  large = false,
}: {
  count: number;
  base: number;
  onChange: (count: number) => void;
  large?: boolean;
}) {
  const button = `flex shrink-0 items-center justify-center rounded-full text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-40 ${
    large ? "size-12" : "size-10"
  }`;
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(count - 1)}
        disabled={count <= 1}
        aria-label={t.fewer}
        className={button}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-2">
          <path d="M5 10h10" strokeLinecap="round" />
        </svg>
      </button>
      <div className="min-w-[6.5rem] text-center" aria-live="polite">
        <span className={`block font-semibold tabular-nums ${large ? "text-2xl" : "text-lg"}`}>
          {servingsLabel(count)}
        </span>
        {count !== base && (
          <button
            type="button"
            onClick={() => onChange(base)}
            className={`text-stone-500 underline-offset-2 hover:underline ${large ? "text-base" : "text-xs"}`}
          >
            {t.servingsOriginal(servingsLabel(base))}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onChange(count + 1)}
        disabled={count >= MAX}
        aria-label={t.more}
        className={button}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-2">
          <path d="M10 5v10M5 10h10" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
