"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { getItemInfo } from "@/lib/categorize";
import { categoryKey } from "@/lib/grocery-sections";
import { db, schema } from "@/lib/db";
import { CookingChangeSchema, RecipeDraftSchema, servingsText, type CookingChange, type RecipeDraft } from "@/lib/recipe-draft";
import { reviseRecipe } from "@/lib/recipe-voice";
import { requireUser } from "@/lib/session";
import { aiToken, wasCancelled } from "@/lib/ai-work";
import { getRecipes } from "@/lib/recipes";
import { findRecipeOptions, readWebRecipe, type WebRecipeOption } from "@/lib/recipe-finder";
import { webRecipeUrl } from "@/lib/web-recipe-url";
import { drawMissingRecipes } from "@/lib/recipe-drawing";

const { mealPlanDays, recipes } = schema;


/** Draws a few saved recipes that have no drawing yet (Opskrifter asks when it shows one). */
export async function drawRecipes(): Promise<number> {
  try {
    await requireUser();
    return await drawMissingRecipes();
  } catch (error) {
    console.error("Drawing recipes failed:", error);
    return 0;
  }
}

export type WebSearchResult = { ok: true; options: WebRecipeOption[] } | { ok: false };

/**
 * The web search on Opskrifter: up to 5 recipes on the web for what is written in the search
 * field, best first. Nothing is saved until one is chosen.
 */
export async function findRecipesOnWeb(query: string, token?: string): Promise<WebSearchResult> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const text = z.string().trim().min(2).max(200).parse(query);
    const options = await findRecipeOptions({
      date: "",
      dish: text,
      description: "",
      cookingTime: "normal",
      absentMemberIds: [],
      ingredients: [],
      recipe: null,
    });
    if (await wasCancelled(workToken)) return { ok: true, options: [] };
    return { ok: true, options };
  } catch (error) {
    console.error("Searching the web for recipes failed:", error);
    return { ok: false };
  }
}

/**
 * A recipe from a page on the web saved under Opskrifter ("Tilføj fra link", or one chosen from
 * the web search): read by the server, written for the family. A page saved before is not saved
 * again. Returns the recipe's id.
 */
export async function addRecipeFromWeb(url: string, token?: string): Promise<{ id: string } | { error: true }> {
  try {
    await requireUser();
    const workToken = aiToken.parse(token);
    const address = webRecipeUrl.parse(url.trim());
    const before = (await getRecipes()).find((recipe) => recipe.recipe?.url === address);
    if (before) {
      // Added by the family now, so the meal plan no longer replaces it.
      await db.update(recipes).set({ replaceable: false }).where(eq(recipes.id, before.id));
      return { id: before.id };
    }
    const found = await readWebRecipe(address);
    if (!found || (await wasCancelled(workToken))) return { error: true };
    const ingredients = await withEmojis(
      found.ingredients.map((item) => ({ name: item.name, amount: item.amount ?? "", emoji: item.emoji ?? null })),
    );
    const [row] = await db
      .insert(recipes)
      .values({
        dish: found.dish,
        description: found.description,
        cookingTime: found.cookingTime,
        ingredients: ingredients.map((item) => ({ name: item.name, amount: item.amount || null, emoji: item.emoji })),
        recipeUrl: found.recipe.url,
        recipeTitle: found.recipe.title,
        recipeSteps: found.recipe.steps,
        recipeServings: found.recipe.servings,
      })
      .returning({ id: recipes.id });
    changed("recipes");
    return { id: row.id };
  } catch (error) {
    console.error("Adding a recipe from the web failed:", error);
    return { error: true };
  }
}

/** Gives a saved recipe 1-5 stars, or takes them away (null). */
export async function rateRecipe(id: string, rating: number | null): Promise<void> {
  await requireUser();
  const stars = z.number().int().min(1).max(5).nullable().parse(rating);
  await db.update(recipes).set({ rating: stars, replaceable: false }).where(eq(recipes.id, z.uuid().parse(id)));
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
      replaceable: false,
    };
    let recipeId: string;
    if (id) {
      recipeId = z.uuid().parse(id);
      // A new name is another dish: drawn again.
      await db
        .update(recipes)
        .set({ ...values, drawing: sql`case when ${recipes.dish} = ${draft.dish} then ${recipes.drawing} else null end` })
        .where(eq(recipes.id, recipeId));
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
        replaceable: false,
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

/**
 * Removes a saved recipe. The meal plan's days keep their own copy, and their dish then opens
 * that (the day's Lav mad) instead of the page that is gone.
 */
export async function deleteRecipe(id: string): Promise<void> {
  await requireUser();
  const recipeId = z.uuid().parse(id);
  await db
    .update(mealPlanDays)
    .set({ recipeUrl: sql`'/meals/' || to_char(${mealPlanDays.date}, 'YYYY-MM-DD') || '/cook'` })
    .where(eq(mealPlanDays.recipeUrl, `/recipes/${recipeId}`));
  await db.delete(recipes).where(eq(recipes.id, recipeId));
  changed("meals");
  changed("recipes");
}
