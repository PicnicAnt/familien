import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { linkDomain } from "@/lib/list-types";
import { getRecipe } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "../loading";
import { DeleteRecipe } from "./delete-recipe";
import { RecipeRating } from "./recipe-rating";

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
          <h1 className="font-display text-3xl leading-tight font-bold tracking-tight text-balance">{recipe.dish}</h1>
          {recipe.description && (
            <p className="border-l-2 border-lilac/40 pl-3.5 leading-relaxed text-stone-500 italic">{recipe.description}</p>
          )}
          <p className="flex flex-wrap gap-x-3 text-sm text-stone-500">
            <span>{strings.meals.cookingTimes[recipe.cookingTime]}</span>
            {recipe.recipe?.servings && <span>{recipe.recipe.servings}</span>}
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
          {recipe.ingredients.length === 0 ? (
            <p className="text-sm text-stone-500">{t.noIngredients}</p>
          ) : (
            <ul className="divide-y divide-stone-200">
              {recipe.ingredients.map((item) => (
                <li key={item.name} className="flex items-baseline gap-3 py-2">
                  <span className="w-20 shrink-0 text-sm text-stone-500">{item.amount}</span>
                  <span className="text-stone-900">
                    {item.name}
                    {item.emoji && <span className="ml-1.5">{item.emoji}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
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
          {recipe.recipe && (
            <a
              href={recipe.recipe.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block pt-1 text-sm text-lilac hover:underline"
            >
              {t.source(linkDomain(recipe.recipe.url))}
            </a>
          )}
        </section>

        <div className="flex justify-end border-t border-stone-200 pt-3">
          <DeleteRecipe id={recipe.id} dish={recipe.dish} />
        </div>
      </article>
    </div>
  );
}
