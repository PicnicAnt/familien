import "server-only";
import { and, asc, desc, gte, lt, lte, ne } from "drizzle-orm";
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
    recipe: row.recipeUrl ? { url: row.recipeUrl, title: row.recipeTitle ?? row.recipeUrl } : null,
  };
}

/** The plan for `days` days from `from` ("YYYY-MM-DD"), with empty days filled in. */
export async function getMealPlan(from: string, days: number): Promise<MealDayDto[]> {
  const to = addDaysIso(from, days - 1);
  const rows = await db
    .select()
    .from(mealPlanDays)
    .where(and(gte(mealPlanDays.date, from), lte(mealPlanDays.date, to)))
    .orderBy(asc(mealPlanDays.date));
  const byDate = new Map(rows.map((row) => [row.date, toDto(row)]));
  return Array.from({ length: days }, (_, index) => {
    const date = addDaysIso(from, index);
    return byDate.get(date) ?? emptyDay(date);
  });
}

/** Dishes from the weeks before `before`, newest first, so suggestions don't repeat them. */
export async function getRecentDishes(before: string, days = 21): Promise<string[]> {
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
