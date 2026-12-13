"use server";

import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { todayIso } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { insertItems } from "@/lib/list-mutations";
import { suggestDinners, type Person } from "@/lib/meal-planner";
import { COOKING_TIMES, emptyDay, PLAN_DAYS, type MealDayDto } from "@/lib/meal-types";
import { getMealPlan, getRecentDishes, toDto } from "@/lib/meals";
import { getOffers, refreshOffers } from "@/lib/offers";
import { requireUser } from "@/lib/session";

const { familyMembers, mealPlanDays, todoLists } = schema;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const dayPatch = z.object({
  dish: z.string().trim().max(120).optional(),
  cookingTime: z.enum(COOKING_TIMES).optional(),
  absentMemberIds: z.array(z.uuid()).max(20).optional(),
});

async function readDay(date: string): Promise<MealDayDto> {
  const [row] = await db.select().from(mealPlanDays).where(eq(mealPlanDays.date, date));
  return row ? toDto(row) : emptyDay(date);
}

async function writeDay(day: MealDayDto, addedToListAt?: Date | null): Promise<MealDayDto> {
  const values = {
    dish: day.dish,
    description: day.description,
    cookingTime: day.cookingTime,
    absentMemberIds: day.absentMemberIds,
    offers: day.offers,
    ingredients: day.ingredients,
    ...(addedToListAt !== undefined ? { addedToListAt } : {}),
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(mealPlanDays)
    .values({ date: day.date, ...values })
    .onConflictDoUpdate({ target: mealPlanDays.date, set: values })
    .returning();
  return toDto(row);
}

/**
 * Changes one day. Writing a dish by hand replaces a suggested one,
 * so its description, offers and ingredients are cleared.
 */
export async function saveMealDay(
  date: string,
  patch: z.input<typeof dayPatch>,
): Promise<MealDayDto> {
  await requireUser();
  const day = await readDay(isoDate.parse(date));
  const changes = dayPatch.parse(patch);
  const dishChanged = changes.dish !== undefined && changes.dish !== day.dish;
  return writeDay(
    {
      ...day,
      ...changes,
      ...(dishChanged ? { description: "", offers: [], ingredients: [] } : {}),
    },
    dishChanged ? null : undefined,
  );
}

export type SuggestResult = { ok: true; days: MealDayDto[] } | { ok: false };

/**
 * Suggests dinners for the given days (Claude Opus, a few seconds to a minute).
 * Days with cooking time "none" are skipped. Returns the updated days.
 */
export async function suggestMeals(dates: string[]): Promise<SuggestResult> {
  try {
    await requireUser();
    const wanted = z.array(isoDate).min(1).max(14).parse(dates);
    const today = todayIso();
    const plan = await getMealPlan(today, PLAN_DAYS);
    const days = plan.filter((day) => wanted.includes(day.date) && day.cookingTime !== "none");
    if (days.length === 0) return { ok: true, days: [] };

    await refreshOffers();
    const [members, offers, recent] = await Promise.all([
      db.select().from(familyMembers).orderBy(asc(familyMembers.sortOrder)),
      getOffers(),
      getRecentDishes(today),
    ]);
    const people: Person[] = members.map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      foodAvoids: member.foodAvoids,
      foodLikes: member.foodLikes,
      favoriteDishes: member.favoriteDishes,
    }));
    const otherDishes = [
      ...plan.filter((day) => !wanted.includes(day.date) && day.dish).map((day) => day.dish),
      ...recent,
    ];

    const rejectedDishes = days.map((day) => day.dish).filter(Boolean);
    const suggestions = await suggestDinners({ days, people, offers, otherDishes, rejectedDishes });
    const updated: MealDayDto[] = [];
    for (const suggestion of suggestions) {
      const day = days.find((entry) => entry.date === suggestion.date);
      if (!day) continue;
      updated.push(await writeDay({ ...day, ...suggestion }, null));
    }
    return { ok: true, days: updated };
  } catch (error) {
    console.error("Meal suggestions failed:", error);
    return { ok: false };
  }
}

/** Puts a day's ingredients on the first shopping list (skipping what is already on it). */
export async function addMealToShoppingList(date: string): Promise<MealDayDto> {
  const user = await requireUser();
  const day = await readDay(isoDate.parse(date));
  const [list] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(eq(todoLists.type, "shopping"))
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.createdAt))
    .limit(1);
  if (!list) throw new Error("There is no shopping list");

  if (day.ingredients.length > 0) {
    await insertItems(
      list.id,
      day.ingredients.map((text) => ({ id: crypto.randomUUID(), text })),
      user.id,
    );
  }
  return writeDay(day, new Date());
}

/** Empties a day's dish (keeps who's home and the cooking time). */
export async function clearMealDay(date: string): Promise<MealDayDto> {
  await requireUser();
  const day = await readDay(isoDate.parse(date));
  return writeDay({ ...day, dish: "", description: "", offers: [], ingredients: [] }, null);
}

