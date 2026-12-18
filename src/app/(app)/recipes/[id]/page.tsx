import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRecipe } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "../loading";
import { RecipeView } from "./recipe-view";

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

  return (
    <div className="space-y-4">
      <Link href="/recipes" className="sky-chip inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm">
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
          <path d="M12.5 4.5L7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t.back}
      </Link>

      <RecipeView recipe={recipe} />
    </div>
  );
}
