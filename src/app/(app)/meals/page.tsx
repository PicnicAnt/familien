import Link from "next/link";
import { todayIso } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { PLAN_DAYS } from "@/lib/meal-types";
import { getMealPlan } from "@/lib/meals";
import { strings } from "@/lib/strings";
import { MealPlanner } from "./meal-planner";

export default async function MealsPage() {
  const today = todayIso();
  const [family, plan] = await Promise.all([getFamilyMembers(), getMealPlan(today, PLAN_DAYS)]);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{strings.meals.title}</h1>
          <p className="text-sm text-stone-500">{strings.meals.intro}</p>
        </div>
        <Link href="/family" className="shrink-0 pt-1 text-sm text-stone-500 hover:text-stone-900">
          {strings.meals.preferencesLink}
        </Link>
      </div>
      <MealPlanner
        key={today}
        today={today}
        initialDays={plan}
        family={family.map((member) => ({ id: member.id, name: member.name, color: member.color }))}
      />
    </div>
  );
}
