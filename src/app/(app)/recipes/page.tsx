import { PageIcon, PageTitle } from "@/components/page-icons";
import Link from "next/link";
import { Suspense } from "react";
import { formatWeekday } from "@/lib/dates";
import { getInventory } from "@/lib/lists";
import { getRecipes } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import RecipesLoading from "./loading";
import { RecipeList } from "./recipe-list";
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
  const { til, q } = await searchParams;
  // ?q=: a search to start with (from "Find opskrift" on the meal plan, the dish).
  const search = typeof q === "string" ? q.slice(0, 200) : "";
  const pickFor = typeof til === "string" && /^\d{4}-\d{2}-\d{2}$/.test(til) ? til : null;
  const [recipes, day, inventory] = await Promise.all([
    getRecipes(),
    pickFor ? getMealDay(pickFor) : null,
    getInventory(),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <PageTitle icon="recipes">{t.title}</PageTitle>
        <div className="flex shrink-0 gap-2">
          {/* A place to go: the meal plan's own icon, like the icons on Madplan. */}
          <Link
            href="/meals"
            aria-label={t.toMealPlan}
            title={t.toMealPlan}
            className="sky-chip flex size-10 items-center justify-center rounded-lg"
          >
            <PageIcon page="meals" size={20} />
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
        </div>
      )}

      {/* Keyed by the day and the search: coming from the meal plan again (the page is kept on
          screen) starts the field and the web search afresh, not with the last text. */}
      <RecipeList key={`${pickFor}|${search}`} recipes={recipes} pickFor={pickFor} query={search} inventory={inventory.items} dayDish={day?.dish ?? ""} />
    </div>
  );
}
