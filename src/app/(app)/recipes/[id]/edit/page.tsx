import { PageIcon } from "@/components/page-icons";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRecipe } from "@/lib/recipes";
import { parseServings } from "@/lib/servings";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "../../loading";
import { BackToRecipes } from "../../back-to-recipes";
import { RecipeForm } from "../../recipe-form";

/** "Rediger opskrift". */
export default function EditRecipePage({ params }: PageProps<"/recipes/[id]/edit">) {
  return (
    <Suspense fallback={<RecipesLoading />}>
      <EditRecipe params={params} />
    </Suspense>
  );
}

async function EditRecipe({ params }: Pick<PageProps<"/recipes/[id]/edit">, "params">) {
  await requireUser();
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();
  return (
    <div className="space-y-4">
      <BackToRecipes href={`/recipes/${recipe.id}`} />
      <div className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold tracking-tight">
          <PageIcon page="recipes" size={28} className="shrink-0 text-lilac" />
          {strings.recipes.form.editTitle}
        </h1>
        <RecipeForm
          id={recipe.id}
          initial={{
            dish: recipe.dish,
            description: recipe.description,
            cookingTime: recipe.cookingTime === "none" ? "normal" : recipe.cookingTime,
            servings: parseServings(recipe.recipe?.servings),
            ingredients: recipe.ingredients,
            steps: recipe.recipe?.steps ?? [],
          }}
        />
      </div>
    </div>
  );
}
