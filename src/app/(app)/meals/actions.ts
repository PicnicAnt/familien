"use server";

import { changed } from "@/lib/cache-tags";
import { getInventory } from "@/lib/lists";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { todayIso } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { getMainShoppingListId, insertItems } from "@/lib/list-mutations";
import { OPTION_COUNT, suggestDinnerOptions, type Person } from "@/lib/meal-planner";
import {
  findRecipe,
  adaptWebRecipe,
  findFridgeRecipeOptions,
  findRecipeOptions,
  type FridgeRecipeOption,
  type WebRecipeOption,
} from "@/lib/recipe-finder";
import { getItemInfo } from "@/lib/categorize";
import type { GrocerySection } from "@/lib/grocery-sections";
import { itemKey } from "@/lib/item-amount";
import { COOKING_TIMES, PLAN_DAYS, isOwnRecipe, type MealDayDto, type MealIngredient } from "@/lib/meal-types";
import { getMealDay, getMealPlan, getRecentDishes, toDto } from "@/lib/meals";
import { getOffers, refreshOffers } from "@/lib/offers";
import { getDinnerOffers } from "@/lib/dinner-offers";
import { getRatedRecipes, getRecipe, keepDayAsRecipe, matchSavedRecipe, sameDish } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { CookingChangeSchema, servingsText, type CookingChange } from "@/lib/recipe-draft";
import { aiToken, wasCancelled } from "@/lib/ai-work";
import { webRecipeUrl } from "@/lib/web-recipe-url";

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
      item.emoji ? item : { ...item, emoji: info.get(itemKey(item.name))?.emoji || null },
    );
  } catch (error) {
    console.error("Ingredient emojis failed:", error);
    return capitalized;
  }
}

/** `about`: what a new recipe is described as under Opskrifter (without this week's offers). */
async function writeDay(input: MealDayDto, about = ""): Promise<MealDayDto> {
  const ingredients = await withEmojis(input.ingredients);
  let day = input;
  // A recipe from the web is always saved, and the day then links to it in the app.
  if (day.dish.trim() && day.recipe && !isOwnRecipe(day.recipe.url)) {
    try {
      const id = await keepDayAsRecipe(day, ingredients, about);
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

export type MealOption = { dish: string; description: string };
export type OptionsResult = { ok: true; options: Record<string, MealOption[]> } | { ok: false };

/**
 * Foreslå ret(ter): several dishes (OPTION_COUNT) for each of the days, the most fitting first,
 * for the family to choose from (Claude Sonnet, a few seconds to a minute). Days with cooking
 * time "none" are skipped. Nothing is saved until one is chosen (chooseMeal).
 * `token`: lets the app stop the work (cancelAiWork).
 */
export async function suggestMealOptions(dates: string[], token?: string): Promise<OptionsResult> {
  try {
    await requireUser();
    const wanted = z.array(isoDate).min(1).max(14).parse(dates);
    const workToken = aiToken.parse(token);
    const today = todayIso();
    const plan = await getMealPlan(today, PLAN_DAYS);
    const days = plan.filter((day) => wanted.includes(day.date) && day.cookingTime !== "none");
    if (days.length === 0) return { ok: true, options: {} };

    await refreshOffers();
    const [members, offers, recent, saved, inventory] = await Promise.all([
      db.select().from(familyMembers).orderBy(asc(familyMembers.sortOrder)),
      getOffers().then(getDinnerOffers),
      getRecentDishes(today),
      getRatedRecipes(),
      getInventory(),
    ]);
    const otherDishes = [...plan.filter((day) => !wanted.includes(day.date) && day.dish).map((day) => day.dish), ...recent];
    // Saved recipes eaten or planned in the last two weeks are not offered again yet.
    const savedRecipes = saved
      .filter((recipe) => !otherDishes.some((dish) => sameDish(dish, recipe.dish)))
      .map((recipe) => ({ dish: recipe.dish, rating: recipe.rating }));
    const byDate = await suggestDinnerOptions({
      days,
      people: toPeople(members),
      offers,
      otherDishes,
      // A day that has a dish asked for another: something clearly different.
      rejectedDishes: days.map((day) => day.dish).filter(Boolean),
      savedRecipes,
      inventory: inventory.items,
    });
    if (await wasCancelled(workToken)) return { ok: true, options: {} };
    // A dish from the last two weeks (or twice in the answer) is left out.
    const shown: string[] = [];
    const options: Record<string, MealOption[]> = {};
    for (const day of days) {
      const kept: MealOption[] = [];
      for (const option of byDate.get(day.date) ?? []) {
        if ([...otherDishes, ...shown].some((dish) => sameDish(dish, option.dish))) continue;
        shown.push(option.dish);
        kept.push(option);
      }
      if (kept.length > 0) options[day.date] = kept.slice(0, OPTION_COUNT);
    }
    return { ok: true, options };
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
        }, found.about),
      ],
    };
  } catch (error) {
    console.error("Finding a recipe failed:", error);
    return { ok: false };
  }
}

export type WebOptionsResult = { ok: true; options: WebRecipeOption[] } | { ok: false };

/**
 * "Find opskrift på nettet": up to 5 recipes from the web to choose from, for what is written in
 * the search field (or the day's dish). Nothing is saved until one is chosen. The day's own
 * recipe page is left out.
 */
export async function findWebRecipeOptions(date: string, dish: string, token?: string): Promise<WebOptionsResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const day = forDish(await readDay(isoDate.parse(date)), dish);
    if (!day.dish.trim()) return { ok: true, options: [] };
    const source = day.recipe && isOwnRecipe(day.recipe.url) ? (await getRecipe(day.recipe.url.split("/").pop() ?? ""))?.recipe?.url : day.recipe?.url;
    const exclude = source && !isOwnRecipe(source) ? [source] : [];
    const options = await findRecipeOptions(day, exclude, (await getInventory()).items);
    if (await wasCancelled(workToken)) return { ok: true, options: [] };
    return { ok: true, options };
  } catch (error) {
    console.error("Finding web recipes failed:", error);
    return { ok: false };
  }
}

export type FridgeResult = { ok: true; fresh: string[]; options: FridgeRecipeOption[] } | { ok: false };

/** Sections whose things keep only a short while: fruit and vegetables, bread, meat and fish, the chilled. */
const SHORT_SHELF_LIFE: GrocerySection[] = ["produce", "bakery", "meat_fish", "cold_cuts", "cheese", "dairy", "eggs"];

/**
 * "Tøm køleskabet": recipes from the web for the day that use what is at home and keeps only a
 * short while (the things on Inventar in those sections; tins, pasta and the like don't count).
 * Each recipe shows which of its ingredients are on Inventar. Nothing is saved until one is
 * chosen (chooseWebRecipe, which puts it on the day).
 */
export async function findFridgeRecipes(date: string, token?: string): Promise<FridgeResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const day = await readDay(isoDate.parse(date));
    const { items } = await getInventory();
    // Sections are cached per text; only things never seen before are asked about (Haiku).
    const info = await getItemInfo(items);
    const fresh = items.filter((item) => {
      const section = info.get(itemKey(item))?.section;
      return section !== undefined && SHORT_SHELF_LIFE.includes(section);
    });
    if (fresh.length === 0 || (await wasCancelled(workToken))) return { ok: true, fresh, options: [] };
    const options = await findFridgeRecipeOptions(day, fresh, items);
    if (await wasCancelled(workToken)) return { ok: true, fresh, options: [] };
    return { ok: true, fresh, options };
  } catch (error) {
    console.error("Tøm køleskabet failed:", error);
    return { ok: false };
  }
}

/** The day as it would be with this dish: another dish than the day's has none of its description. */
function forDish(day: MealDayDto, dish: string): MealDayDto {
  const text = z.string().trim().max(200).parse(dish);
  return !text || text === day.dish ? day : { ...day, dish: text, description: "" };
}

/**
 * One of the web recipes chosen: read, written for the family (with this week's offers) and saved
 * to the day, named as the recipe chosen (not as what was searched for).
 */
export async function chooseWebRecipe(date: string, dish: string, url: string, token?: string): Promise<SuggestResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const saved = await readDay(isoDate.parse(date));
    const day = forDish(saved, dish);
    await refreshOffers();
    const found = await adaptWebRecipe(day, webRecipeUrl.parse(url), await getDinnerOffers(await getOffers()));
    const current = await readDay(day.date);
    if (!found || current.dish !== saved.dish || (await wasCancelled(workToken))) return { ok: false };
    return {
      ok: true,
      days: [
        await writeDay({
          ...current,
          dish: found.recipe?.title || day.dish,
          recipe: found.recipe ?? current.recipe,
          // Its own description: the old one was for another dish.
          description: found.description || day.description,
          // A new recipe: its ingredients replace the old recipe's (what is on the list is kept).
          ingredients: found.ingredients ? mergeIngredients(current.ingredients, found.ingredients) : current.ingredients,
        }, found.about),
      ],
    };
  } catch (error) {
    console.error("Choosing a web recipe failed:", error);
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

