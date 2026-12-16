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

/** Saved recipes by dishKey, so the meal plan can show which dishes are saved. */
export async function getSavedDishes(): Promise<Record<string, string>> {
  const all = await getRecipes();
  return Object.fromEntries(all.map((recipe) => [dishKey(recipe.dish), recipe.id]));
}
