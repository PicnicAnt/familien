"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { getMealDay } from "@/lib/meals";
import { dishKey, getRecipes } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

const { recipes } = schema;

/**
 * "Gem opskrift": keeps a day's dish from the meal plan as a recipe, with its ingredients and
 * the recipe found for it. A dish saved before is updated instead. Returns the recipe's id.
 */
export async function saveRecipeFromDay(date: string): Promise<{ id: string } | { error: true }> {
  try {
    await requireUser();
    const day = await getMealDay(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(date));
    if (!day.dish.trim()) return { error: true };
    const values = {
      dish: day.dish.trim(),
      description: day.description,
      cookingTime: day.cookingTime === "none" ? "normal" : day.cookingTime,
      ingredients: day.ingredients.map((item) => ({
        name: item.name,
        amount: item.amount ?? null,
        emoji: item.emoji ?? null,
      })),
      recipeUrl: day.recipe?.url ?? null,
      recipeTitle: day.recipe?.title ?? null,
      recipeSteps: day.recipe?.steps ?? [],
      recipeServings: day.recipe?.servings ?? null,
    };
    const existing = (await getRecipes()).find((recipe) => dishKey(recipe.dish) === dishKey(day.dish));
    let id: string;
    if (existing) {
      await db.update(recipes).set(values).where(eq(recipes.id, existing.id));
      id = existing.id;
    } else {
      const [row] = await db.insert(recipes).values(values).returning({ id: recipes.id });
      id = row.id;
    }
    changed("recipes");
    return { id };
  } catch (error) {
    console.error("Saving the recipe failed:", error);
    return { error: true };
  }
}

/** Gives a saved recipe 1-5 stars, or takes them away (null). */
export async function rateRecipe(id: string, rating: number | null): Promise<void> {
  await requireUser();
  const stars = z.number().int().min(1).max(5).nullable().parse(rating);
  await db.update(recipes).set({ rating: stars }).where(eq(recipes.id, z.uuid().parse(id)));
  changed("recipes");
}

/** Removes a saved recipe. The meal plan's days keep their own copy. */
export async function deleteRecipe(id: string): Promise<void> {
  await requireUser();
  await db.delete(recipes).where(eq(recipes.id, z.uuid().parse(id)));
  changed("recipes");
}
