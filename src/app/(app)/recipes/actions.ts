"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { getItemInfo } from "@/lib/categorize";
import { categoryKey } from "@/lib/grocery-sections";
import { db, schema } from "@/lib/db";
import { getMealDay } from "@/lib/meals";
import { CookingChangeSchema, RecipeDraftSchema, servingsText, type CookingChange, type RecipeDraft } from "@/lib/recipe-draft";
import { reviseRecipe } from "@/lib/recipe-voice";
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

/**
 * Saves a recipe written or edited in the app. A new one links to its own page, so it works in
 * the meal plan like one from the web. Returns its id.
 */
export async function saveRecipe(id: string | null, input: RecipeDraft): Promise<{ id: string } | { error: true }> {
  try {
    await requireUser();
    const draft = RecipeDraftSchema.parse(input);
    if (!draft.dish) return { error: true };
    const ingredients = await withEmojis(draft.ingredients.filter((item) => item.name));
    const values = {
      dish: draft.dish,
      description: draft.description,
      cookingTime: draft.cookingTime,
      ingredients: ingredients.map((item) => ({ name: item.name, amount: item.amount || null, emoji: item.emoji })),
      recipeSteps: draft.steps.filter(Boolean),
      recipeServings: servingsText(draft.servings),
    };
    let recipeId: string;
    if (id) {
      recipeId = z.uuid().parse(id);
      await db.update(recipes).set(values).where(eq(recipes.id, recipeId));
      // Written in the app before it had a link of its own (or the link was lost): give it one.
      await db
        .update(recipes)
        .set({ recipeUrl: `/recipes/${recipeId}`, recipeTitle: draft.dish })
        .where(and(eq(recipes.id, recipeId), isNull(recipes.recipeUrl)));
    } else {
      const [row] = await db.insert(recipes).values(values).returning({ id: recipes.id });
      recipeId = row.id;
      await db
        .update(recipes)
        .set({ recipeUrl: `/recipes/${recipeId}`, recipeTitle: draft.dish })
        .where(eq(recipes.id, recipeId));
    }
    changed("recipes");
    return { id: recipeId };
  } catch (error) {
    console.error("Saving the recipe failed:", error);
    return { error: true };
  }
}

/**
 * New or renamed ingredients get their emoji like items on the shopping list: known names from
 * the database, new ones from Claude (the "Sortér efter butik" call). Without it they go without.
 */
async function withEmojis(ingredients: RecipeDraft["ingredients"]): Promise<RecipeDraft["ingredients"]> {
  const missing = ingredients.filter((item) => !item.emoji).map((item) => item.name);
  if (missing.length === 0) return ingredients;
  try {
    const info = await getItemInfo(missing);
    return ingredients.map((item) =>
      item.emoji ? item : { ...item, emoji: info.get(categoryKey(item.name))?.emoji || null },
    );
  } catch (error) {
    console.error("Emojis for the recipe failed:", error);
    return ingredients;
  }
}

/** A change by voice in Lav mad for a saved recipe: ingredients, steps and servings only. */
export async function saveRecipeCookingChange(id: string, input: CookingChange): Promise<{ ok: true } | { error: true }> {
  try {
    await requireUser();
    const recipeId = z.uuid().parse(id);
    const change = CookingChangeSchema.parse(input);
    const ingredients = await withEmojis(change.ingredients.filter((item) => item.name));
    await db
      .update(recipes)
      .set({
        ingredients: ingredients.map((item) => ({ name: item.name, amount: item.amount || null, emoji: item.emoji })),
        recipeSteps: change.steps.filter(Boolean),
        recipeServings: servingsText(change.servings),
      })
      .where(eq(recipes.id, recipeId));
    await db
      .update(recipes)
      .set({ recipeUrl: `/recipes/${recipeId}`, recipeTitle: sql`coalesce(${recipes.recipeTitle}, ${recipes.dish})` })
      .where(and(eq(recipes.id, recipeId), isNull(recipes.recipeUrl)));
    changed("recipes");
    return { ok: true };
  } catch (error) {
    console.error("Saving the recipe's change failed:", error);
    return { error: true };
  }
}

/** "Ret med tale": the recipe changed as the spoken message asks. Not saved; the form shows it. */
export async function reviseRecipeByVoice(
  input: RecipeDraft,
  instruction: string,
): Promise<{ draft: RecipeDraft; summary: string } | { error: true }> {
  try {
    await requireUser();
    const draft = RecipeDraftSchema.parse(input);
    const text = z.string().trim().min(2).max(1000).parse(instruction);
    return (await reviseRecipe(draft, text)) ?? { error: true };
  } catch (error) {
    console.error("Revising the recipe failed:", error);
    return { error: true };
  }
}

/** Removes a saved recipe. The meal plan's days keep their own copy. */
export async function deleteRecipe(id: string): Promise<void> {
  await requireUser();
  await db.delete(recipes).where(eq(recipes.id, z.uuid().parse(id)));
  changed("recipes");
}
