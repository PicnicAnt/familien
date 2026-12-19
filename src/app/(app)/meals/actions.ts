"use server";

import { changed } from "@/lib/cache-tags";
import { getInventory } from "@/lib/lists";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { todayIso } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { getMainShoppingListId, insertItems } from "@/lib/list-mutations";
import { OPTION_COUNT, suggestDinnerOptions, suggestDinners, type Person } from "@/lib/meal-planner";
import { findRecipe } from "@/lib/recipe-finder";
import { getItemInfo } from "@/lib/categorize";
import { categoryKey } from "@/lib/grocery-sections";
import { COOKING_TIMES, PLAN_DAYS, isOwnRecipe, type MealDayDto, type MealIngredient } from "@/lib/meal-types";
import { getMealDay, getMealPlan, getRecentDishes, toDto } from "@/lib/meals";
import { getOffers, refreshOffers } from "@/lib/offers";
import { getDinnerOffers } from "@/lib/dinner-offers";
import { getRatedRecipes, getRecipe, keepDayAsRecipe, matchSavedRecipe, sameDish } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { CookingChangeSchema, servingsText, type CookingChange } from "@/lib/recipe-draft";
import { aiToken, wasCancelled } from "@/lib/ai-work";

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

async function writeDay(input: MealDayDto): Promise<MealDayDto> {
  const ingredients = await withEmojis(input.ingredients);
  let day = input;
  // A recipe from the web is always saved, and the day then links to it in the app.
  if (day.dish.trim() && day.recipe && !isOwnRecipe(day.recipe.url)) {
    try {
      const id = await keepDayAsRecipe(day, ingredients);
      day = { ...day, recipe: { ...day.recipe, url: `/recipes/${id}` } };
      changed("recipes");
    } catch (error) {
      console.error("Keeping the recipe failed:", error);
    }
  }
  const values = {
    dish: day.dish,
    description: day.description,
    cookingTime: day.cookingTime,
    absentMemberIds: day.absentMemberIds,
    ingredients,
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
 * A change by voice in Lav mad for a day: its ingredients (keeping offers and what is on the
 * list), steps and servings. A day without a recipe gets one that points to its cooking page.
 */
export async function saveDayCookingChange(date: string, input: CookingChange): Promise<{ ok: true } | { error: true }> {
  try {
    await requireUser();
    const day = await readDay(isoDate.parse(date));
    const change = CookingChangeSchema.parse(input);
    const before = new Map(day.ingredients.map((item) => [item.name.toLocaleLowerCase("da-DK"), item]));
    const ingredients: MealIngredient[] = change.ingredients
      .filter((item) => item.name)
      .map((item) => {
        const old = before.get(item.name.toLocaleLowerCase("da-DK"));
        return {
          name: item.name,
          amount: item.amount || null,
          emoji: old?.emoji ?? item.emoji ?? null,
          offer: old?.offer ?? null,
          onList: old?.onList ?? false,
        };
      });
    const steps = change.steps.filter(Boolean);
    const recipe =
      day.recipe || steps.length > 0
        ? {
            url: day.recipe?.url ?? `/meals/${day.date}/cook`,
            title: day.recipe?.title ?? day.dish,
            steps,
            servings: servingsText(change.servings),
          }
        : null;
    await writeDay({ ...day, ingredients, recipe });
    return { ok: true };
  } catch (error) {
    console.error("Saving the day's change failed:", error);
    return { error: true };
  }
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
 * Suggests dinners for the given days (Claude Sonnet, a few seconds to a minute).
 * Days with cooking time "none" are skipped. Returns the updated days.
 */
/** `token`: lets the app stop the work (cancelAiWork); then nothing is saved. */
export async function suggestMeals(dates: string[], token?: string): Promise<SuggestResult> {
  try {
    await requireUser();
    const wanted = z.array(isoDate).min(1).max(14).parse(dates);
    const workToken = aiToken.parse(token);
    const today = todayIso();
    const plan = await getMealPlan(today, PLAN_DAYS);
    const days = plan.filter((day) => wanted.includes(day.date) && day.cookingTime !== "none");
    if (days.length === 0) return { ok: true, days: [] };

    await refreshOffers();
    const [members, offers, recent, saved, inventory] = await Promise.all([
      db.select().from(familyMembers).orderBy(asc(familyMembers.sortOrder)),
      getOffers().then(getDinnerOffers),
      getRecentDishes(today),
      getRatedRecipes(),
      getInventory(),
    ]);
    const people = toPeople(members);
    const otherDishes = [
      ...plan.filter((day) => !wanted.includes(day.date) && day.dish).map((day) => day.dish),
      ...recent,
    ];

    const rejectedDishes = days.map((day) => day.dish).filter(Boolean);
    // Saved recipes eaten or planned in the last two weeks are not offered again yet.
    const savedRecipes = saved
      .filter((recipe) => !otherDishes.some((dish) => sameDish(dish, recipe.dish)))
      .map((recipe) => ({ dish: recipe.dish, rating: recipe.rating }));
    let suggestions = await suggestDinners({ days, people, offers, otherDishes, rejectedDishes, savedRecipes, inventory: inventory.items });
    // A dish from the last two weeks (or twice in the same answer) is asked for once more.
    const seen: string[] = [];
    const repeats = suggestions.filter((suggestion) => {
      const repeat = [...otherDishes, ...seen].some((dish) => sameDish(dish, suggestion.dish));
      seen.push(suggestion.dish);
      return repeat;
    });
    if (repeats.length > 0) {
      const again = await suggestDinners({
        days: days.filter((day) => repeats.some((repeat) => repeat.date === day.date)),
        people,
        offers,
        otherDishes: [...otherDishes, ...suggestions.map((suggestion) => suggestion.dish)],
        rejectedDishes: [...rejectedDishes, ...repeats.map((repeat) => repeat.dish)],
        savedRecipes,
        inventory: inventory.items,
      });
      suggestions = suggestions.map((suggestion) => again.find((other) => other.date === suggestion.date) ?? suggestion);
    }
    if (await wasCancelled(workToken)) return { ok: true, days: [] };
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

export type MealOption = { dish: string; description: string };
export type OptionsResult = { ok: true; options: MealOption[] } | { ok: false };

/**
 * Foreslå ret for one day: several dishes (OPTION_COUNT), the most fitting first, for the
 * family to choose from. Nothing is saved until one is chosen (chooseMeal).
 */
export async function suggestMealOptions(date: string, token?: string): Promise<OptionsResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const today = todayIso();
    const plan = await getMealPlan(today, PLAN_DAYS);
    const day = plan.find((entry) => entry.date === isoDate.parse(date));
    if (!day || day.cookingTime === "none") return { ok: true, options: [] };

    await refreshOffers();
    const [members, offers, recent, saved, inventory] = await Promise.all([
      db.select().from(familyMembers).orderBy(asc(familyMembers.sortOrder)),
      getOffers().then(getDinnerOffers),
      getRecentDishes(today),
      getRatedRecipes(),
      getInventory(),
    ]);
    const otherDishes = [...plan.filter((entry) => entry.date !== day.date && entry.dish).map((entry) => entry.dish), ...recent];
    const savedRecipes = saved
      .filter((recipe) => !otherDishes.some((dish) => sameDish(dish, recipe.dish)))
      .map((recipe) => ({ dish: recipe.dish, rating: recipe.rating }));
    const options = await suggestDinnerOptions({
      days: [day],
      people: toPeople(members),
      offers,
      otherDishes,
      rejectedDishes: day.dish ? [day.dish] : [],
      savedRecipes,
      inventory: inventory.items,
    });
    if (await wasCancelled(workToken)) return { ok: true, options: [] };
    // A dish from the last two weeks (or twice in the answer) is left out.
    const shown: MealOption[] = [];
    for (const option of options) {
      if ([...otherDishes, ...shown.map((other) => other.dish)].some((dish) => sameDish(dish, option.dish))) continue;
      shown.push(option);
    }
    return { ok: true, options: shown.slice(0, OPTION_COUNT) };
  } catch (error) {
    console.error("Meal options failed:", error);
    return { ok: false };
  }
}

/** One of the dishes from Foreslå ret, chosen for the day: saved without a recipe yet. */
export async function chooseMeal(date: string, option: MealOption): Promise<MealDayDto> {
  await requireUser();
  const day = await readDay(isoDate.parse(date));
  const chosen = z.object({ dish: z.string().trim().min(1).max(120), description: z.string().trim().max(600) }).parse(option);
  return writeDay({ ...day, ...chosen, ingredients: [], recipe: null });
}

/**
 * Searches the web for a recipe for the day's dish and replaces the ingredients with the
 * recipe's own (with amounts and offers). ok with an unchanged day means none was found.
 */
export async function findMealRecipe(date: string, another = false, token?: string): Promise<SuggestResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const day = await readDay(isoDate.parse(date));
    if (!day.dish.trim()) return { ok: true, days: [day] };
    await refreshOffers();
    // "Another" asks for a different recipe than the one shown.
    // A day's recipe links to its saved copy: the page it came from is what is excluded.
    const source = day.recipe && isOwnRecipe(day.recipe.url) ? (await getRecipe(day.recipe.url.split("/").pop() ?? ""))?.recipe?.url : day.recipe?.url;
    const exclude = another && source && !isOwnRecipe(source) ? [source] : [];
    // A recipe the family saved for this dish is used as it is, without searching the web.
    const known = another ? null : await matchSavedRecipe(day.dish);
    const found = await findRecipe(day, await getDinnerOffers(await getOffers()), exclude, known, (await getInventory()).items);
    // The dish may have been changed while searching: keep only a matching result.
    const current = await readDay(day.date);
    if (!found || current.dish !== day.dish || (await wasCancelled(workToken))) return { ok: true, days: [current] };
    return {
      ok: true,
      days: [
        await writeDay({
          ...current,
          recipe: found.recipe ?? current.recipe,
          // A dish typed by hand has no description yet: the recipe gives it one.
          description: current.description || found.description,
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
 * "Vælg opskrift": a saved recipe as the day's dinner, as it is: its dish, description, time,
 * ingredients and steps. No Claude, so it is instant.
 */
export async function chooseSavedRecipe(date: string, recipeId: string): Promise<SuggestResult> {
  try {
    await requireUser();
    const day = await readDay(isoDate.parse(date));
    const recipe = await getRecipe(z.uuid().parse(recipeId));
    if (!recipe) return { ok: false };
    return {
      ok: true,
      days: [
        await writeDay({
          ...day,
          dish: recipe.dish,
          description: recipe.description,
          cookingTime: recipe.cookingTime === "none" ? day.cookingTime : recipe.cookingTime,
          ingredients: mergeIngredients(
            day.ingredients,
            recipe.ingredients.map((item) => ({ ...item, offer: null, onList: false })),
          ),
          // Linked to the saved recipe itself, so it is not saved again.
          recipe: {
            url: `/recipes/${recipe.id}`,
            title: recipe.recipe?.title ?? recipe.dish,
            steps: recipe.recipe?.steps ?? [],
            servings: recipe.recipe?.servings ?? null,
          },
        }),
      ],
    };
  } catch (error) {
    console.error("Choosing a recipe failed:", error);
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

