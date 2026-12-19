import { PageIcon } from "@/components/page-icons";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "../loading";
import { RecipeForm } from "../recipe-form";
import { BackToRecipes } from "../back-to-recipes";

/** "Ny opskrift": a recipe written in the app. */
export default function NewRecipePage() {
  return (
    <Suspense fallback={<RecipesLoading />}>
      <NewRecipe />
    </Suspense>
  );
}

async function NewRecipe() {
  await requireUser();
  return (
    <div className="space-y-4">
      <BackToRecipes href="/recipes" />
      <div className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold tracking-tight">
          <PageIcon page="recipes" size={28} className="shrink-0 text-lilac" />
          {strings.recipes.form.newTitle}
        </h1>
        <RecipeForm
          id={null}
          initial={{
            dish: "",
            description: "",
            cookingTime: "normal",
            servings: 4,
            ingredients: [{ name: "", amount: null, emoji: null }],
            steps: [""],
          }}
        />
      </div>
    </div>
  );
}
