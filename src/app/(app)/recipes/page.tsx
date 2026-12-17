import Link from "next/link";
import { Suspense } from "react";
import { formatWeekday } from "@/lib/dates";
import { getRecipes } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "./loading";
import { FindOnWeb, PickRecipe } from "./pick-recipe";
import { getMealDay } from "@/lib/meals";

const t = strings.recipes;

/**
 * "Opskrifter": the dishes saved from the meal plan. With ?til=<date> (from "Vælg opskrift" on
 * a day in the meal plan), each recipe has a "Vælg" button that puts it on that day.
 */
export default function RecipesPage({ searchParams }: PageProps<"/recipes">) {
  return (
    <Suspense fallback={<RecipesLoading />}>
      <RecipesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function RecipesContent({ searchParams }: Pick<PageProps<"/recipes">, "searchParams">) {
  await requireUser();
  const { til } = await searchParams;
  const pickFor = typeof til === "string" && /^\d{4}-\d{2}-\d{2}$/.test(til) ? til : null;
  const [recipes, day] = await Promise.all([getRecipes(), pickFor ? getMealDay(pickFor) : null]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <div className="flex shrink-0 gap-2">
          <Link href="/meals" className="sky-chip rounded-lg px-3 py-2 text-sm">
            {t.toMealPlan}
          </Link>
          <Link href="/recipes/new" className="flex items-center gap-1 rounded-lg bg-lilac px-3 py-2 text-sm font-semibold text-night hover:bg-lilac/90">
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
              <path d="M10 4.5v11M4.5 10h11" strokeLinecap="round" />
            </svg>
            {t.newRecipe}
          </Link>
        </div>
      </div>

      {pickFor && (
        <div className="space-y-3 rounded-2xl bg-white p-4 text-sm text-stone-800 shadow-sm ring-1 ring-lilac/50">
          <p className="first-letter:uppercase">{t.pickFor(formatWeekday(pickFor))}</p>
          {/* A dish on the day: or search the web for a recipe for it. */}
          {day?.dish && <FindOnWeb date={pickFor} dish={day.dish} another={!!day.recipe} />}
        </div>
      )}

      {recipes.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-stone-600 shadow-sm ring-1 ring-stone-200">{t.empty}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {recipes.map((recipe) => (
            <li key={recipe.id} className="relative">
              <Link
                href={`/recipes/${recipe.id}`}
                className={`flex h-full flex-col gap-1.5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 transition hover:ring-lilac/60 ${pickFor ? "pb-16" : ""}`}
              >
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
                  <span className="line-clamp-2 text-sm leading-relaxed text-stone-500 italic">
                    {recipe.description}
                  </span>
                )}
                <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-stone-500">
                  <span>{strings.meals.cookingTimes[recipe.cookingTime]}</span>
                  {recipe.ingredients.length > 0 && <span>{t.ingredientCount(recipe.ingredients.length)}</span>}
                  {recipe.recipe && recipe.recipe.steps.length > 0 && <span>{t.stepCount(recipe.recipe.steps.length)}</span>}
                  {recipe.recipe?.servings && <span>{recipe.recipe.servings}</span>}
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
