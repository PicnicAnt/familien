import "server-only";
import { and, asc, desc, gte, lt, lte, ne } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";
import { addDaysIso } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import {
  COOKING_TIMES,
  emptyDay,
  type CookingTime,
  type MealDayDto,
} from "@/lib/meal-types";

const { mealPlanDays } = schema;

type Row = typeof mealPlanDays.$inferSelect;

export function toDto(row: Row): MealDayDto {
  return {
    date: row.date,
    dish: row.dish,
    description: row.description,
    cookingTime: (COOKING_TIMES as readonly string[]).includes(row.cookingTime)
      ? (row.cookingTime as CookingTime)
      : "normal",
    absentMemberIds: row.absentMemberIds,
    ingredients: row.ingredients,
    recipe: row.recipeUrl
      ? {
          url: row.recipeUrl,
          title: row.recipeTitle ?? row.recipeUrl,
          steps: row.recipeSteps,
          servings: row.recipeServings,
        }
      : null,
  };
}

/**
 * A day not planned yet. It takes its cooking time from the same weekday the week before
 * (or the one before that), since the weeks often follow the same schedule.
 */
function newDay(date: string, byDate: Map<string, MealDayDto>): MealDayDto {
  const earlier = byDate.get(addDaysIso(date, -7)) ?? byDate.get(addDaysIso(date, -14));
  return earlier ? { ...emptyDay(date), cookingTime: earlier.cookingTime } : emptyDay(date);
}

async function daysBetween(from: string, to: string): Promise<Map<string, MealDayDto>> {
  const rows = await db
    .select()
    .from(mealPlanDays)
    .where(and(gte(mealPlanDays.date, from), lte(mealPlanDays.date, to)))
    .orderBy(asc(mealPlanDays.date));
  return new Map(rows.map((row) => [row.date, toDto(row)]));
}

/** The plan for `days` days from `from` ("YYYY-MM-DD"), with empty days filled in. */
export async function getMealPlan(from: string, days: number): Promise<MealDayDto[]> {
  // Two weeks back as well, for the cooking times of days not planned yet.
  const byDate = await daysBetween(addDaysIso(from, -14), addDaysIso(from, days - 1));
  return Array.from({ length: days }, (_, index) => {
    const date = addDaysIso(from, index);
    return byDate.get(date) ?? newDay(date, byDate);
  });
}

/** getMealPlan for the page, cached until a day changes. Callers check the login first. */
export async function getCachedMealPlan(from: string, days: number): Promise<MealDayDto[]> {
  "use cache";
  cacheTag(TAGS.meals);
  return getMealPlan(from, days);
}

/** One day, as getMealPlan would show it. */
export async function getMealDay(date: string): Promise<MealDayDto> {
  const byDate = await daysBetween(addDaysIso(date, -14), date);
  return byDate.get(date) ?? newDay(date, byDate);
}

/** Dishes from the two weeks before `before`, newest first, so suggestions don't repeat them. */
export async function getRecentDishes(before: string, days = 14): Promise<string[]> {
  const rows = await db
    .select({ dish: mealPlanDays.dish })
    .from(mealPlanDays)
    .where(
      and(
        gte(mealPlanDays.date, addDaysIso(before, -days)),
        lt(mealPlanDays.date, before),
        ne(mealPlanDays.dish, ""),
      ),
    )
    .orderBy(desc(mealPlanDays.date));
  return rows.map((row) => row.dish);
}
