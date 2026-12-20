"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { haveIngredient, inventoryWords } from "@/lib/inventory-match";
import type { SavedRecipeDto } from "@/lib/recipes";
import { strings } from "@/lib/strings";
import { ListIcon } from "@/components/list-icons";
import { COOKING_TIME_ICON } from "@/lib/meal-types";
import { PickRecipe } from "./pick-recipe";
import { isLink, useWebRecipes } from "./web-recipes";
import { drawRecipes } from "./actions";

const t = strings.recipes;

/** Little words that say nothing about the dish ("med", "og"…). */
const LITTLE = new Set(["med", "og", "i", "på", "til", "af", "en", "et", "den", "det", "de", "fra", "eller"]);

const words = (text: string) =>
  text
    .toLocaleLowerCase("da-DK")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !LITTLE.has(word));

/**
 * How well a recipe fits the search: one point per word of it found in the dish (two), the
 * description or the ingredients. A word fits as the start of one ("frikadelle" → "frikadeller").
 */
function score(recipe: SavedRecipeDto, query: string[]): number {
  const dish = words(recipe.dish);
  const rest = words([recipe.description, ...recipe.ingredients.map((item) => item.name)].join(" "));
  const fits = (list: string[], word: string) => list.some((other) => other.startsWith(word) || (word.startsWith(other) && other.length >= 4));
  return query.reduce((sum, word) => sum + (fits(dish, word) ? 2 : fits(rest, word) ? 1 : 0), 0);
}

/**
 * The saved recipes, with a search field: what fits best comes first, and what does not fit at
 * all is left out. `query` starts it off (from "Find opskrift" on the meal plan: the dish).
 */
export function RecipeList({
  recipes,
  pickFor,
  query: initialQuery,
  inventory,
  dayDish,
}: {
  recipes: SavedRecipeDto[];
  pickFor: string | null;
  query: string;
  /** What the family has at home: among equal fits, recipes that use more of it come first. */
  inventory: string[];
  /** The dish on the day being picked for: what the web is searched for when the field is empty. */
  dayDish: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const web = useWebRecipes(pickFor);
  const router = useRouter();
  // Recipes not drawn yet are drawn a few at a time (Haiku), and shown when ready. Once per list.
  const undrawn = recipes.filter((recipe) => recipe.drawing === null).length;
  const asked = useRef(-1);
  useEffect(() => {
    if (undrawn === 0 || asked.current === undrawn) return;
    asked.current = undrawn;
    void drawRecipes().then(() => router.refresh(), () => {});
  }, [undrawn, router]);
  // On Opskrifter the web is searched for what is written; picking for a day, also the day's dish.
  const webText = query.trim() || (pickFor ? dayDish : "");
  // How many of each recipe's ingredients are at home.
  const have = useMemo(() => {
    const home = inventoryWords(inventory);
    return new Map(
      recipes.map((recipe) => [recipe.id, recipe.ingredients.filter((item) => haveIngredient(item.name, home)).length]),
    );
  }, [recipes, inventory]);
  const shown = useMemo(() => {
    const wanted = words(query);
    if (wanted.length === 0) return recipes;
    return recipes
      .map((recipe) => ({ recipe, fit: score(recipe, wanted) }))
      .filter((entry) => entry.fit > 0)
      .sort(
        (a, b) =>
          b.fit - a.fit ||
          (have.get(b.recipe.id) ?? 0) - (have.get(a.recipe.id) ?? 0) ||
          (b.recipe.rating ?? 0) - (a.recipe.rating ?? 0),
      )
      .map((entry) => entry.recipe);
  }, [recipes, query, have]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 fill-none stroke-stone-500 stroke-2"
        >
          <circle cx="8.5" cy="8.5" r="5" />
          <path d="M12.5 12.5 17 17" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter with a link saves its recipe (a search stays in the saved recipes).
            if (event.key === "Enter" && !pickFor && isLink(query)) {
              event.preventDefault();
              web.run(query);
            }
          }}
          placeholder={t.searchPlaceholder}
          aria-label={t.search}
          enterKeyHint="search"
          className="min-h-11 w-full rounded-xl bg-white py-2 pr-12 pl-10 text-stone-900 shadow-sm ring-1 ring-stone-200 outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-lilac"
        />
        {/* The web is searched for what is written (picking for a day: or the day's dish); a link is saved. */}
        <div className="absolute top-1/2 right-1 -translate-y-1/2">{web.button(webText)}</div>
      </div>
      {web.choices}

      {recipes.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-stone-600 shadow-sm ring-1 ring-stone-200">{t.empty}</p>
      ) : shown.length === 0 ? (
        !isLink(query) && <p className="px-1 text-sm text-stone-500">{t.noMatch(query.trim())}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map((recipe) => (
            <li key={recipe.id} className="relative">
              <Link
                href={`/recipes/${recipe.id}`}
                className={`flex h-full items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 transition hover:ring-lilac/60 ${pickFor ? "pb-16" : ""}`}
              >
                {/* A small line drawing of the dish, in a badge like the lists' icons, and the time under it. */}
                <span className="flex w-14 shrink-0 flex-col items-center gap-1.5">
                <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-[rgba(255,255,255,0.06)] text-lilac">
                  {recipe.drawing && recipe.drawing.length > 0 ? (
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      {recipe.drawing.map((path, index) => (
                        <path key={index} d={path} />
                      ))}
                    </svg>
                  ) : (
                    <span className={recipe.drawing === null ? "animate-pulse opacity-60" : ""}>
                      <ListIcon icon="pan" size={22} />
                    </span>
                  )}
                </span>
                <span
                  title={strings.meals.cookingTimes[recipe.cookingTime]}
                  className="flex items-center gap-1 text-[11px] leading-none font-medium whitespace-nowrap text-stone-500"
                >
                  <ListIcon icon={COOKING_TIME_ICON[recipe.cookingTime]} size={12} />
                  <span className="sr-only">{strings.meals.cookingTimes[recipe.cookingTime]}</span>
                  <span aria-hidden>{strings.meals.cookingTimesShort[recipe.cookingTime]}</span>
                </span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-stone-900">{recipe.dish}</span>
                  {recipe.rating && (
                    <span className="shrink-0 text-sm text-amber-400" aria-label={t.stars(recipe.rating)}>
                      {"★".repeat(recipe.rating)}
                      <span className="text-stone-300">{"★".repeat(5 - recipe.rating)}</span>
                    </span>
                  )}
                </span>
                {recipe.description && (
                  <span className="line-clamp-2 text-sm leading-relaxed text-stone-500 italic">{recipe.description}</span>
                )}
                </span>
              </Link>
              {pickFor && <PickRecipe date={pickFor} id={recipe.id} dish={recipe.dish} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
