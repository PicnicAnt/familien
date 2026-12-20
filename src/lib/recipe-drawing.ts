import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { changed } from "@/lib/cache-tags";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";

// A small line drawing is an easy task: Haiku, low effort, a tenth of a cent or less.
const MODEL = "claude-haiku-5-5";
/** Recipes drawn per visit to Opskrifter, so a long list is drawn a little at a time. */
const DRAW_PER_VISIT = 4;
const MAX_PATHS = 8;
const MAX_PATH_LENGTH = 600;

export const DRAWING_PROMPT = `Du tegner et lille ikon af en ret til en dansk families opskriftsapp.

Stilen er som appens andre ikoner: enkle streger på et 24 × 24-gitter (koordinater fra 1 til 23), tegnet med 2 px streg, runde ender og hjørner og ingen udfyldning. Tegn retten, som man ser den – fx en tallerken spaghetti med kødsovs, en pizza, en skål suppe, et stykke kage – så den kan genkendes i 40 px. Få streger: hellere enkelt og tydeligt end detaljeret. Ingen tekst, ingen baggrund, ingen ramme.

Svar med paths: 2-${MAX_PATHS} SVG-stier (kun d-attributten, fx "M4 13h16a8 8 0 0 1-16 0z"), som tilsammen er tegningen.`;

const DrawingSchema = z.object({ paths: z.array(z.string()) });

/** Only path commands and numbers: the paths are put in the page as they are. */
const SAFE_PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;

/** The dish drawn as line paths for a 24 × 24 icon, or null if no usable drawing came back. */
export async function drawDish(dish: string, description: string): Promise<string[] | null> {
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 3000,
    output_config: { effort: "low", format: betaZodOutputFormat(DrawingSchema) },
    system: [{ type: "text", text: DRAWING_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: [`Ret: ${dish}`, description ? `Beskrivelse: ${description}` : null].filter(Boolean).join("\n") }],
  });
  await recordAiUsage("recipe-drawing", MODEL, response.usage);
  const paths = (response.parsed_output?.paths ?? [])
    .map((path) => path.trim())
    .filter((path) => path && path.length <= MAX_PATH_LENGTH && SAFE_PATH.test(path))
    .slice(0, MAX_PATHS);
  return paths.length > 0 ? paths : null;
}

/**
 * Draws saved recipes that have no drawing yet, a few at a time, oldest first. A drawing that
 * fails is saved as none (an empty list), so it isn't tried again and again. Returns how many
 * were drawn.
 */
export async function drawMissingRecipes(): Promise<number> {
  const missing = await db
    .select({ id: schema.recipes.id, dish: schema.recipes.dish, description: schema.recipes.description })
    .from(schema.recipes)
    .where(isNull(schema.recipes.drawing))
    .orderBy(asc(schema.recipes.createdAt))
    .limit(DRAW_PER_VISIT);
  if (missing.length === 0) return 0;
  const drawn = await Promise.all(
    missing.map(async (recipe) => {
      const paths = await drawDish(recipe.dish, recipe.description).catch((error) => {
        console.error("Drawing a recipe failed:", error);
        return null;
      });
      await db.update(schema.recipes).set({ drawing: paths ?? [] }).where(eq(schema.recipes.id, recipe.id));
      return paths ? 1 : 0;
    }),
  );
  changed("recipes");
  return drawn.reduce<number>((sum, one) => sum + one, 0);
}
