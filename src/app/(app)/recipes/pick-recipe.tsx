"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { strings } from "@/lib/strings";
import { chooseSavedRecipe } from "../meals/actions";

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
