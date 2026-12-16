import "server-only";
import { desc, eq } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import type { CookingTime, MealRecipe } from "@/lib/meal-types";

const { recipes } = schema;

/** A saved recipe: the dish, what goes in it and, when one was found, its method from the web. */
export type SavedRecipeDto = {
  id: string;
  dish: string;
  description: string;
  cookingTime: CookingTime;
  /** 1-5 stars, or null. */
  rating: number | null;
  ingredients: { name: string; amount: string | null; emoji: string | null }[];
  recipe: MealRecipe | null;
};

type Row = typeof recipes.$inferSelect;

function toDto(row: Row): SavedRecipeDto {
  return {
    id: row.id,
    dish: row.dish,
    description: row.description,
    cookingTime: row.cookingTime as CookingTime,
    rating: row.rating,
    ingredients: row.ingredients.map((item) => ({
      name: item.name,
      amount: item.amount ?? null,
      emoji: item.emoji ?? null,
    })),
    recipe:
      row.recipeUrl && row.recipeTitle
        ? { url: row.recipeUrl, title: row.recipeTitle, steps: row.recipeSteps, servings: row.recipeServings }
        : null,
  };
}

/** All saved recipes, newest first. */
export async function getRecipes(): Promise<SavedRecipeDto[]> {
  "use cache";
  cacheTag(TAGS.recipes);
  const rows = await db.select().from(recipes).orderBy(desc(recipes.createdAt));
  return rows.map(toDto);
}

/** One saved recipe, or null. */
export async function getRecipe(id: string): Promise<SavedRecipeDto | null> {
  "use cache";
  cacheTag(TAGS.recipes);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(recipes).where(eq(recipes.id, id));
  return row ? toDto(row) : null;
}

/** The dish a recipe is saved under, compared without case or spaces at the ends. */
export const dishKey = (dish: string) => dish.trim().toLocaleLowerCase("da-DK");

/** Little words left out when dishes are compared: "spaghetti kødsovs" is "Spaghetti med kødsovs". */
const FILLER = new Set(["med", "og", "i", "på", "a", "à", "en", "et", "til", "af", "fra", "the", "with", "hjemmelavet", "hjemmelavede"]);

function words(dish: string): Set<string> {
  return new Set(
    dish
      .toLocaleLowerCase("da-DK")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter((word) => word && !FILLER.has(word)),
  );
}

/** Whether two dishes are the same, written a little differently (see findSavedRecipe). */
export function sameDish(a: string, b: string): boolean {
  const first = words(a);
  const second = words(b);
  if (first.size === 0 || second.size === 0) return false;
  const [short, long] = first.size <= second.size ? [first, second] : [second, first];
  const shared = [...short].filter((word) => long.has(word)).length;
  return shared === short.size && (short.size === long.size || short.size >= 2);
}

/**
 * The saved recipe for a dish, also when it is written a little differently: the same words
 * apart from little ones ("med", "og"…), or all of the shorter one's (at least two) in the
 * longer. The best rated wins when several fit. Null when none does.
 */
export async function findSavedRecipe(dish: string): Promise<SavedRecipeDto | null> {
  const fits = (await getRecipes()).filter((recipe) => sameDish(dish, recipe.dish));
  fits.sort((a, b) => (b.rating ?? 3) - (a.rating ?? 3));
  return fits[0] ?? null;
}

/** Saved recipes by dishKey, so the meal plan can show which dishes are saved. */
export async function getSavedDishes(): Promise<Record<string, string>> {
  const all = await getRecipes();
  return Object.fromEntries(all.map((recipe) => [dishKey(recipe.dish), recipe.id]));
}
