import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { linkDomain } from "@/lib/list-types";
import { isOwnRecipe } from "@/lib/meal-types";
import { getRecipe } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "../loading";
import { DeleteRecipe } from "./delete-recipe";
import { RecipeIngredients } from "./recipe-ingredients";
import { RecipeRating } from "./recipe-rating";
import { RecipeVoice } from "./recipe-voice";
import { parseServings } from "@/lib/servings";

const t = strings.recipes;

/** One saved recipe: its ingredients and method, with "Lav mad". */
export default function RecipePage({ params }: PageProps<"/recipes/[id]">) {
  return (
    <Suspense fallback={<RecipesLoading />}>
      <RecipeContent params={params} />
    </Suspense>
  );
}

async function RecipeContent({ params }: Pick<PageProps<"/recipes/[id]">, "params">) {
  await requireUser();
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();
  const steps = recipe.recipe?.steps ?? [];
  const canCook = recipe.ingredients.length > 0 || steps.length > 0;

  return (
    <div className="space-y-4">
      <Link href="/recipes" className="sky-chip inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm">
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
          <path d="M12.5 4.5L7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t.back}
      </Link>

      <article className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <header className="space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 flex-1 font-display text-3xl leading-tight font-bold tracking-tight text-balance">
              {recipe.dish}
            </h1>
            <RecipeVoice
              target={{ recipe: recipe.id }}
              draft={{
                dish: recipe.dish,
                description: recipe.description,
                cookingTime: recipe.cookingTime === "none" ? "normal" : recipe.cookingTime,
                servings: parseServings(recipe.recipe?.servings),
                ingredients: recipe.ingredients,
                steps: recipe.recipe?.steps ?? [],
              }}
            />
          </div>
          {recipe.description && (
            <p className="border-l-2 border-lilac/40 pl-3.5 leading-relaxed text-stone-500 italic">{recipe.description}</p>
          )}
          <p className="flex flex-wrap gap-x-3 text-sm text-stone-500">
            <span>{strings.meals.cookingTimes[recipe.cookingTime]}</span>
          </p>
          <div className="-ml-2 flex flex-wrap items-center gap-x-3">
            <RecipeRating key={recipe.rating ?? 0} id={recipe.id} dish={recipe.dish} rating={recipe.rating} />
            <span className="text-xs text-stone-500">{t.ratingHint}</span>
          </div>
        </header>

        {canCook && (
          <Link
            href={`/recipes/${recipe.id}/cook`}
            aria-label={strings.meals.cook.openFor(recipe.dish)}
            className="flex min-h-12 w-fit items-center gap-2 rounded-xl bg-lilac px-5 font-semibold text-night hover:bg-lilac/90"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.8]">
              <path
                d="M3 9h14M4.5 9v5.5a2 2 0 002 2h7a2 2 0 002-2V9M7 6.5c0-1 .8-1.2.8-2.2M10 6.5c0-1 .8-1.2.8-2.2M13 6.5c0-1 .8-1.2.8-2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {strings.meals.cook.open}
          </Link>
        )}

        <section aria-labelledby="ingredients" className="space-y-2">
          <h2 id="ingredients" className="font-semibold">
            {t.ingredients}
          </h2>
          <RecipeIngredients
            dish={recipe.dish}
            servings={recipe.recipe?.servings ?? null}
            ingredients={recipe.ingredients}
          />
        </section>

        <section aria-labelledby="steps" className="space-y-2">
          <h2 id="steps" className="font-semibold">
            {t.steps}
          </h2>
          {steps.length === 0 ? (
            <p className="text-sm text-stone-500">{t.noSteps}</p>
          ) : (
            <ol className="space-y-3">
              {steps.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-lilac/20 text-sm font-semibold text-lilac">
                    {index + 1}
                  </span>
                  <p className="pt-0.5 leading-relaxed text-stone-800">{step}</p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-stone-200 pt-3">
          <Link
            href={`/recipes/${recipe.id}/edit`}
            aria-label={t.editFor(recipe.dish)}
            className="flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[1.8]">
              <path d="M13.5 3.5l3 3L7 16H4v-3z" strokeLinejoin="round" />
            </svg>
            {t.edit}
          </Link>
          <DeleteRecipe id={recipe.id} dish={recipe.dish} />
        </div>

        {/* The page it came from: linked only here. */}
        {recipe.recipe && !isOwnRecipe(recipe.recipe.url) && (
          <a
            href={recipe.recipe.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-sm text-stone-500 underline decoration-stone-300 underline-offset-2 hover:text-lilac"
          >
            {t.source(linkDomain(recipe.recipe.url))}
          </a>
        )}
      </article>
    </div>
  );
}
