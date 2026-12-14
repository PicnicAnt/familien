"use server";

import { changed } from "@/lib/cache-tags";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { todayIso } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { getMainShoppingListId, insertItems } from "@/lib/list-mutations";
import { findIngredients, suggestDinners, type Person } from "@/lib/meal-planner";
import { findRecipe } from "@/lib/recipe-finder";
import { getItemInfo } from "@/lib/categorize";
import { categoryKey } from "@/lib/grocery-sections";
import { COOKING_TIMES, PLAN_DAYS, type MealDayDto, type MealIngredient } from "@/lib/meal-types";
import { getMealDay, getMealPlan, getRecentDishes, toDto } from "@/lib/meals";
import { getOffers, refreshOffers } from "@/lib/offers";
import { requireUser } from "@/lib/session";

const { familyMembers, mealPlanDays } = schema;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const dayPatch = z.object({
  dish: z.string().trim().max(120).optional(),
  cookingTime: z.enum(COOKING_TIMES).optional(),
  absentMemberIds: z.array(z.uuid()).max(20).optional(),
});

/** The day as shown, so a day not planned yet keeps last week's cooking time when saved. */
const readDay = getMealDay;

/**
 * Ingredients as on the shopping list: "Gulerødder" with "🥕". Emojis come from the same
 * cache as the list's; new ingredients only. A failed lookup leaves them without one.
 */
async function withEmojis(ingredients: MealIngredient[]): Promise<MealIngredient[]> {
  const capitalized = ingredients.map((item) => ({
    ...item,
    name: item.name.charAt(0).toLocaleUpperCase("da-DK") + item.name.slice(1),
  }));
  // Also those without one: the cache may know one now (e.g. 🧂 for spices).
  const missing = capitalized.filter((item) => !item.emoji);
  if (missing.length === 0) return capitalized;
  try {
    const info = await getItemInfo(missing.map((item) => item.name));
    return capitalized.map((item) =>
      item.emoji ? item : { ...item, emoji: info.get(categoryKey(item.name))?.emoji || null },
    );
  } catch (error) {
    console.error("Ingredient emojis failed:", error);
    return capitalized;
  }
}

async function writeDay(day: MealDayDto): Promise<MealDayDto> {
  const values = {
    dish: day.dish,
    description: day.description,
    cookingTime: day.cookingTime,
    absentMemberIds: day.absentMemberIds,
    ingredients: await withEmojis(day.ingredients),
    recipeUrl: day.recipe?.url ?? null,
    recipeTitle: day.recipe?.title ?? null,
    recipeSteps: day.recipe?.steps ?? [],
    recipeServings: day.recipe?.servings ?? null,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(mealPlanDays)
    .values({ date: day.date, ...values })
    .onConflictDoUpdate({ target: mealPlanDays.date, set: values })
    .returning();
  changed("meals");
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
  return writeDay({
    ...day,
    ...changes,
    ...(dishChanged ? { description: "", ingredients: [], recipe: null } : {}),
  });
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
    const people = toPeople(members);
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
      updated.push(await writeDay({ ...day, ...suggestion, recipe: null }));
    }
    return { ok: true, days: updated };
  } catch (error) {
    console.error("Meal suggestions failed:", error);
    return { ok: false };
  }
}

/** Finds the ingredients (with offers) for a dish typed by hand. */
export async function findMealIngredients(date: string): Promise<SuggestResult> {
  try {
    await requireUser();
    const day = await readDay(isoDate.parse(date));
    if (!day.dish.trim()) return { ok: true, days: [] };

    await refreshOffers();
    const [members, offers] = await Promise.all([
      db.select().from(familyMembers).orderBy(asc(familyMembers.sortOrder)),
      getOffers(),
    ]);
    const found = await findIngredients({ day, people: toPeople(members), offers });
    // The dish may have been changed while Claude was working: keep only a matching result.
    const current = await readDay(day.date);
    if (current.dish !== day.dish) return { ok: true, days: [current] };
    return { ok: true, days: [await writeDay({ ...current, ...found })] };
  } catch (error) {
    console.error("Finding ingredients failed:", error);
    return { ok: false };
  }
}

/**
 * Searches the web for a recipe for the day's dish and replaces the ingredients with the
 * recipe's own (with amounts and offers). ok with an unchanged day means none was found.
 */
export async function findMealRecipe(date: string, another = false): Promise<SuggestResult> {
  try {
    await requireUser();
    const day = await readDay(isoDate.parse(date));
    if (!day.dish.trim()) return { ok: true, days: [day] };
    await refreshOffers();
    // "Another" asks for a different recipe than the one shown.
    const exclude = another && day.recipe ? [day.recipe.url] : [];
    const found = await findRecipe(day, await getOffers(), exclude);
    // The dish may have been changed while searching: keep only a matching result.
    const current = await readDay(day.date);
    if (!found || current.dish !== day.dish) return { ok: true, days: [current] };
    return {
      ok: true,
      days: [
        await writeDay({
          ...current,
          recipe: found.recipe,
          ingredients: found.ingredients
            ? mergeIngredients(current.ingredients, found.ingredients)
            : current.ingredients,
        }),
      ],
    };
  } catch (error) {
    console.error("Finding a recipe failed:", error);
    return { ok: false };
  }
}

/**
 * The recipe's ingredients, keeping what was already put on the shopping list: those stay
 * marked "på listen" (or are kept at the end if the recipe doesn't use them).
 */
function mergeIngredients(current: MealIngredient[], fromRecipe: MealIngredient[]): MealIngredient[] {
  const key = (name: string) => name.toLocaleLowerCase("da-DK");
  const onList = new Set(current.filter((item) => item.onList).map((item) => key(item.name)));
  const merged = fromRecipe.map((item) => ({ ...item, onList: onList.has(key(item.name)) }));
  const used = new Set(merged.map((item) => key(item.name)));
  return [...merged, ...current.filter((item) => item.onList && !used.has(key(item.name)))];
}

function toPeople(members: (typeof familyMembers.$inferSelect)[]): Person[] {
  return members.map((member) => ({
    id: member.id,
    name: member.name,
    role: member.role,
    foodAvoids: member.foodAvoids,
    foodLikes: member.foodLikes,
    favoriteDishes: member.favoriteDishes,
  }));
}

/** Puts the chosen ingredients of a day on the main shopping list (skipping what is already on it). */
export async function addIngredientsToShoppingList(
  date: string,
  names: string[],
): Promise<MealDayDto> {
  const user = await requireUser();
  const day = await readDay(isoDate.parse(date));
  const chosen = new Set(z.array(z.string().max(200)).max(50).parse(names));
  const listId = await getMainShoppingListId();
  if (!listId) throw new Error("There is no shopping list");

  const toAdd = day.ingredients.filter((item) => chosen.has(item.name));
  if (toAdd.length > 0) {
    await insertItems(
      listId,
      toAdd.map((item) => ({ id: crypto.randomUUID(), text: item.name })),
      user.id,
    );
    changed("lists");
  }
  return writeDay({
    ...day,
    ingredients: day.ingredients.map((item) =>
      chosen.has(item.name) ? { ...item, onList: true } : item,
    ),
  });
}

/** Empties a day's dish (keeps who's home and the cooking time). */
export async function clearMealDay(date: string): Promise<MealDayDto> {
  await requireUser();
  const day = await readDay(isoDate.parse(date));
  return writeDay({ ...day, dish: "", description: "", ingredients: [], recipe: null });
}

