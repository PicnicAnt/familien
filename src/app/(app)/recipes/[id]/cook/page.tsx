import { CookSkeleton } from "@/components/cook-skeleton";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRecipe } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { CookingMode } from "../../../meals/[date]/cook/cooking-mode";

/** Cooking mode for a saved recipe, as for a day in the meal plan. */
export default function RecipeCookPage({ params }: PageProps<"/recipes/[id]/cook">) {
  return (
    <Suspense fallback={<CookSkeleton />}>
      <CookContent params={params} />
    </Suspense>
  );
}

async function CookContent({ params }: Pick<PageProps<"/recipes/[id]/cook">, "params">) {
  await requireUser();
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();
  return (
    <CookingMode
      recipeId={recipe.id}
      backHref={`/recipes/${recipe.id}`}
      dish={recipe.dish}
      ingredients={recipe.ingredients}
      recipe={recipe.recipe}
    />
  );
}
