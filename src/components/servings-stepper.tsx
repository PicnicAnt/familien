"use client";

import { useState, useSyncExternalStore } from "react";
import { servingsLabel } from "@/lib/servings";
import { strings } from "@/lib/strings";

const t = strings.recipes;
const CHANGE_EVENT = "familien:servings";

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
    // No upper limit: a page's "100" may mean 100 cookies.
    const clamped = Math.max(1, next);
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
      {/* A fixed width: the buttons stay put however the text under the number changes. */}
      <div className={`shrink-0 text-center whitespace-nowrap ${large ? "w-48" : "w-36"}`} aria-live="polite">
        <span className={`block font-semibold tabular-nums ${large ? "text-2xl" : "text-lg"}`}>
          <CountField count={count} onChange={onChange} />
          {count === 1 ? " person" : " personer"}
        </span>
        {count !== base && (
          <button
            type="button"
            onClick={() => onChange(base)}
            aria-label={t.servingsBack(servingsLabel(base))}
            className={`text-stone-500 underline-offset-2 hover:underline ${large ? "text-base" : "text-xs"}`}
          >
            {t.servingsOriginal(base)}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onChange(count + 1)}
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

/**
 * The number itself, to type a new one (100 → 200 without 100 taps). Looks like the text
 * around it; underlined to show it can be changed. Set on Enter or when left; Escape undoes.
 */
function CountField({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  // What is typed while editing; null when not editing (then the count shows).
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(count);

  function commit() {
    if (draft === null) return;
    const value = Number.parseInt(draft, 10);
    if (Number.isInteger(value) && value > 0 && value !== count) onChange(value);
    setDraft(null);
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      value={shown}
      aria-label={t.servingsCount}
      onFocus={(event) => {
        setDraft(String(count));
        event.target.select();
      }}
      onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 5))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
      style={{ width: `${Math.max(shown.length, 1) + 0.6}ch` }}
      className="rounded-md bg-transparent p-0 text-center font-semibold text-inherit tabular-nums underline decoration-stone-400 decoration-dotted underline-offset-4 outline-none focus:bg-stone-100 focus:no-underline focus:ring-2 focus:ring-lilac"
    />
  );
}
