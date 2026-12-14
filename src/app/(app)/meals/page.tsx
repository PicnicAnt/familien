import Link from "next/link";
import { Fresh } from "@/components/fresh";
import { pageToday } from "@/lib/clock";
import { getFamilyMembers } from "@/lib/family";
import { PLAN_DAYS } from "@/lib/meal-types";
import { getCachedMealPlan } from "@/lib/meals";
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
  const [family, plan, calendar] = await Promise.all([
    getFamilyMembers(),
    getCachedMealPlan(today, PLAN_DAYS),
    getCalendarEvents(),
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
        <Link href="/family" className="shrink-0 text-sm text-stone-500 hover:text-stone-900">
          {strings.meals.preferencesLink}
        </Link>
      </div>
      <MealPlanner
        key={today}
        today={today}
        initialDays={plan}
        events={events}
        family={family.map((member) => ({ id: member.id, name: member.name, color: member.color }))}
      />
    </div>
  );
}
