import "server-only";
import { desc, eq } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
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

/**
 * Whether two dishes are the same, written a little differently (see findSavedRecipe). One
 * word alone is the same as a dish that starts with it: "Flæskesteg" and "Flæskesteg med
 * brunede kartofler og rødkål" (the rest is what goes with it).
 */
export function sameDish(a: string, b: string): boolean {
  const first = words(a);
  const second = words(b);
  if (first.size === 0 || second.size === 0) return false;
  const head = (set: Set<string>) => [...set][0];
  if ((first.size === 1 && head(first) === head(second)) || (second.size === 1 && head(second) === head(first))) return true;
  const [short, long] = first.size <= second.size ? [first, second] : [second, first];
  const shared = [...short].filter((word) => long.has(word)).length;
  return shared === short.size && (short.size === long.size || short.size >= 2);
}

/**
 * The saved recipe for a dish, also when it is written a little differently: the same words
 * apart from little ones ("med", "og"…), all of the shorter one's (at least two) in the
 * longer, or one word that the saved dish starts with. The best rated wins when several fit. Null when none does.
 */
export async function findSavedRecipe(dish: string): Promise<SavedRecipeDto | null> {
  const fits = (await getRecipes()).filter((recipe) => sameDish(dish, recipe.dish));
  fits.sort((a, b) => (b.rating ?? 3) - (a.rating ?? 3));
  return fits[0] ?? null;
}

const PickSchema = z.object({
  /** The number of the saved recipe that is the same dish, or null. */
  index: z.number().int().nullable(),
});

/**
 * The saved recipe for a dish the family typed themselves: by its words (findSavedRecipe), and
 * else Claude (Haiku, a hundredth of a cent) judges whether it is one of the saved dishes
 * under another name ("spagetti bolognese" is "Spaghetti med kødsovs").
 */
export async function matchSavedRecipe(dish: string): Promise<SavedRecipeDto | null> {
  const byWords = await findSavedRecipe(dish);
  if (byWords) return byWords;
  const saved = await getRecipes();
  if (saved.length === 0 || !dish.trim()) return null;
  try {
    const model = "claude-haiku-5-5";
    const response = await getClaude().beta.messages.parse({
      model,
      max_tokens: 500,
      output_config: { effort: "low", format: betaZodOutputFormat(PickSchema) },
      system:
        "Du får en ret fra en dansk families madplan og en nummereret liste over familiens gemte opskrifter. Svar med nummeret på den opskrift, der er den samme ret (også under et andet navn eller med en anden stavning), eller null, hvis ingen er det. Det er hovedretten, der tæller: tilbehør (kartofler, sauce, rødkål, ris, brød, salat) gør ikke en ret til en anden, så \"Flæskesteg\" er den samme som \"Flæskesteg med brunede kartofler og rødkål\". En anden hovedingrediens eller tilberedning er en anden ret (fx lasagne og spaghetti med kødsovs).",
      messages: [
        {
          role: "user",
          content: `Ret: ${dish}\n\nGemte opskrifter:\n${saved.map((recipe, index) => `${index}: ${recipe.dish}`).join("\n")}`,
        },
      ],
    });
    await recordAiUsage("find-recipe", model, response.usage);
    const index = response.parsed_output?.index;
    return index != null && index >= 0 && index < saved.length ? saved[index] : null;
  } catch (error) {
    console.error("Matching a saved recipe failed:", error);
    return null;
  }
}

/** Saved recipes by dishKey, so the meal plan can show which dishes are saved. */
export async function getSavedDishes(): Promise<Record<string, string>> {
  const all = await getRecipes();
  return Object.fromEntries(all.map((recipe) => [dishKey(recipe.dish), recipe.id]));
}
