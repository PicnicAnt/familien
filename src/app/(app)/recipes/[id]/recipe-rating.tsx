"use client";

import { useState } from "react";
import { strings } from "@/lib/strings";
import { rateRecipe } from "../actions";

const t = strings.recipes;

/** 1-5 stars for a saved recipe. A tap on the chosen star takes the rating away. */
export function RecipeRating({ id, dish, rating }: { id: string; dish: string; rating: number | null }) {
  const [value, setValue] = useState(rating);

  function rate(stars: number) {
    const next = stars === value ? null : stars;
    const before = value;
    setValue(next);
    rateRecipe(id, next).catch(() => {
      setValue(before);
      window.alert(t.rateFailed);
    });
  }

  return (
    <div role="group" aria-label={t.rateLabel(dish)} className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          onClick={() => rate(stars)}
          aria-pressed={value !== null && stars <= value}
          aria-label={t.stars(stars)}
          title={t.stars(stars)}
          className="flex size-10 items-center justify-center rounded-lg hover:bg-stone-100"
        >
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            className={`size-6 stroke-[1.5] ${value !== null && stars <= value ? "fill-amber-400 stroke-amber-400" : "fill-none stroke-stone-400"}`}
          >
            <path d="m10 2.5 2.3 4.8 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.7Z" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
      <span className="sr-only" aria-live="polite">
        {value ? t.stars(value) : t.notRated}
      </span>
    </div>
  );
}
