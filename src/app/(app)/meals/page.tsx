import { PageIcon, PageTitle } from "@/components/page-icons";
import Link from "next/link";
import { Fresh } from "@/components/fresh";
import { pageToday } from "@/lib/clock";
import { getFamilyMembers } from "@/lib/family";
import { isOwnRecipe, PLAN_DAYS } from "@/lib/meal-types";
import { getCachedMealPlan } from "@/lib/meals";
import { getInventory } from "@/lib/lists";
import { linkDomain } from "@/lib/list-types";
import { getRecipes } from "@/lib/recipes";
import { strings } from "@/lib/strings";
import { MealPlanner } from "./meal-planner";
import { Suspense } from "react";
import MealsLoading from "./loading";
import { requireUser } from "@/lib/session";
import { getCalendarEvents } from "@/lib/calendar";
import { eventsByDay } from "@/lib/day-events";

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function MealsPage() {
  return (
    <Suspense fallback={<MealsLoading />}>
      <MealsContent />
    </Suspense>
  );
}

async function MealsContent() {
  await requireUser();
  const today = await pageToday();
  const [family, plan, calendar, inventory, recipes] = await Promise.all([
    getFamilyMembers(),
    getCachedMealPlan(today, PLAN_DAYS),
    getCalendarEvents(),
    getInventory(),
    getRecipes(),
  ]);
  // The calendar beside each day, to see who is home and how busy the day is. None if it can't be read.
  const events =
    calendar.status === "ok" ? eventsByDay(
          calendar.events,
          plan.map((day) => day.date),
          family.map((member) => member.name.split(" ")[0]),
        ) : {};

  // Where each planned recipe is from: a day links to the saved recipe, which knows its web page.
  const planned = new Set(plan.map((day) => day.recipe?.url));
  const recipeSources = Object.fromEntries(
    recipes
      .filter((recipe) => planned.has(`/recipes/${recipe.id}`))
      .map(({ id, recipe }) => [`/recipes/${id}`, recipe && !isOwnRecipe(recipe.url) ? linkDomain(recipe.url) : strings.meals.ownRecipe]),
  );

  return (
    <div className="space-y-4">
      <Fresh />
      <div className="flex items-center justify-between gap-3">
        <PageTitle icon="meals">{strings.meals.title}</PageTitle>
        {/* Places to go, not actions: two small icons. */}
        <div className="flex shrink-0 gap-2">
          <Link
            href="/recipes"
            aria-label={strings.recipes.link}
            title={strings.recipes.link}
            className="sky-chip flex size-10 items-center justify-center rounded-lg"
          >
            <PageIcon page="recipes" size={20} />
          </Link>
          <Link
            href="/family"
            aria-label={strings.meals.preferencesLink}
            title={strings.meals.preferencesLink}
            className="sky-chip flex size-10 items-center justify-center rounded-lg"
          >
            <PageIcon page="members" size={20} />
          </Link>
        </div>
      </div>
      <MealPlanner
        key={today}
        today={today}
        initialDays={plan}
        events={events}
        family={family.map((member) => ({ id: member.id, name: member.name, color: member.color }))}
        inventory={inventory.items}
        inventoryListId={inventory.listId}
        recipeSources={recipeSources}
      />
    </div>
  );
}
