import Link from "next/link";
import { Fresh } from "@/components/fresh";
import { pageToday } from "@/lib/clock";
import { getFamilyMembers } from "@/lib/family";
import { PLAN_DAYS } from "@/lib/meal-types";
import { getCachedMealPlan } from "@/lib/meals";
import { getInventory } from "@/lib/lists";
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
  const [family, plan, calendar, inventory] = await Promise.all([
    getFamilyMembers(),
    getCachedMealPlan(today, PLAN_DAYS),
    getCalendarEvents(),
    getInventory(),
  ]);
  // The calendar beside each day, to see who is home and how busy the day is. None if it can't be read.
  const events =
    calendar.status === "ok" ? eventsByDay(
          calendar.events,
          plan.map((day) => day.date),
          family.map((member) => member.name.split(" ")[0]),
        ) : {};

  return (
    <div className="space-y-4">
      <Fresh />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{strings.meals.title}</h1>
        {/* Places to go, not actions: two small icons. */}
        <div className="flex shrink-0 gap-2">
          <Link
            href="/recipes"
            aria-label={strings.recipes.link}
            title={strings.recipes.link}
            className="sky-chip flex size-10 items-center justify-center rounded-lg"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.8]">
              <path d="M5.5 3.5h9a1 1 0 0 1 1 1v12l-5.5-3.5-5.5 3.5v-12a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/family"
            aria-label={strings.meals.preferencesLink}
            title={strings.meals.preferencesLink}
            className="sky-chip flex size-10 items-center justify-center rounded-lg"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.8]" strokeLinecap="round">
              {/* Two people: the way to Medlemmer, where each one's food is set. */}
              <circle cx="7.5" cy="6.5" r="2.5" />
              <path d="M2.5 16.5v-.5a5 5 0 0110 0v.5" />
              <circle cx="14" cy="7.5" r="2" />
              <path d="M14.5 12a4 4 0 013.5 4v.5" />
            </svg>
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
      />
    </div>
  );
}
