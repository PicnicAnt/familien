"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { strings } from "@/lib/strings";
import { cancelAiWork } from "@/lib/ai-cancel";
import { chooseSavedRecipe, findMealRecipe } from "../meals/actions";

const t = strings.recipes;

/** "Vælg": puts the recipe on the meal plan's day, then goes back to the meal plan. */
export function PickRecipe({ date, id, dish }: { date: string; id: string; dish: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function pick() {
    setBusy(true);
    const result = await chooseSavedRecipe(date, id).catch(() => ({ ok: false }) as const);
    if (result.ok) {
      router.push("/meals");
    } else {
      setBusy(false);
      window.alert(t.pickFailed);
    }
  }

  return (
    <button
      type="button"
      onClick={pick}
      disabled={busy}
      aria-label={t.pickDish(dish)}
      // Over the card's bottom right corner; the card itself still opens the recipe.
      className={`absolute right-3 bottom-3 min-h-10 rounded-lg bg-lilac px-4 text-sm font-semibold text-night hover:bg-lilac/90 disabled:opacity-60 ${busy ? "animate-pulse" : ""}`}
    >
      {t.pick}
    </button>
  );
}

/**
 * "Find opskrift" for the day's dish: Claude searches the web (or "Find ny opskrift" for another
 * than the day's). Found: back to the meal plan. A tap while it searches stops it.
 */
export function FindOnWeb({ date, dish, another }: { date: string; dish: string; another: boolean }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const m = strings.meals;
  const label = another ? m.findNewRecipe : m.findRecipe;

  async function find() {
    const work = crypto.randomUUID();
    setToken(work);
    setNotFound(false);
    const result = await findMealRecipe(date, another, work).catch(() => ({ ok: false }) as const);
    setToken((current) => {
      if (current !== work) return current;
      const found = result.ok ? result.days[0]?.recipe : null;
      if (found) router.push("/meals");
      else setNotFound(true);
      return null;
    });
  }

  function stop() {
    if (token) void cancelAiWork(token);
    setToken(null);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        onClick={token ? stop : find}
        aria-label={token ? `${m.findingRecipe}, ${strings.ai.stopHint}` : `${label}: ${dish}`}
        className={`relative flex min-h-10 items-center gap-2 rounded-lg px-3 font-medium text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100 ${
          token ? "ai-busy ring-0" : ""
        }`}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-5 shrink-0 fill-none stroke-current stroke-[1.6]" strokeLinecap="round">
          <path d="M3.5 15.5v-11A1.5 1.5 0 0 1 5 3h9.5v6M3.5 15.5A1.5 1.5 0 0 0 5 17h4M3.5 15.5A1.5 1.5 0 0 1 5 14h4" strokeLinejoin="round" />
          <circle cx="13.8" cy="13.3" r="2.8" />
          <path d="M15.9 15.4l2.1 2.1" />
        </svg>
        {token ? m.findingRecipeShort : `${label}: ${dish}`}
      </button>
      {notFound && (
        <span className="text-stone-600">
          {another ? m.noOtherRecipe : m.noRecipe}{" "}
          <a
            href={`https://www.google.com/search?q=${encodeURIComponent(`opskrift ${dish}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-stone-300 underline-offset-2"
          >
            {m.searchYourself}
          </a>
        </span>
      )}
    </div>
  );
}
