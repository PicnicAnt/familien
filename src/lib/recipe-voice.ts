import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
import type { RecipeDraft } from "@/lib/recipe-draft";

const MODEL = "claude-haiku-5-5";

const RevisedSchema = z.object({
  dish: z.string(),
  description: z.string(),
  /** How many people, or null when the recipe doesn't say. */
  servings: z.number().int().nullable(),
  ingredients: z.array(z.object({ amount: z.string().nullable(), name: z.string() })),
  steps: z.array(z.string()),
  /** One short Danish sentence on what was changed, for the screen. */
  summary: z.string(),
});

export const PROMPT = `Du retter en opskrift i en dansk families app ud fra en besked, de har indtalt (talegenkendelse, så der kan være stavefejl og manglende tegnsætning).
Gør præcis det, de beder om, og lad resten stå uændret, ord for ord. Fx: "brug 500 gram oksekød" ændrer mængden ved oksekødet; "drop baconen" fjerner bacon fra ingredienserne og fra trinene; "tilføj et trin om at lade det hvile 10 minutter" indsætter et trin det rigtige sted; "den er til 6" ændrer antal personer (uden at regne mængderne om, medmindre de beder om det).
Mængder skrives kort på dansk: "500 g", "2 dl", "1 spsk", "2 stk.". Ingrediensnavne med stort begyndelsesbogstav. Trin er hele sætninger.
Er beskeden ikke en rettelse til opskriften, så ret intet og forklar det kort i summary.
summary: én kort sætning om, hvad du har ændret, fx "Oksekød er nu 500 g, og bacon er fjernet."`;

/** The recipe changed as asked in a spoken (or typed) message. Null when Claude can't answer. */
export async function reviseRecipe(
  draft: RecipeDraft,
  instruction: string,
): Promise<{ draft: RecipeDraft; summary: string } | null> {
  const current = {
    dish: draft.dish,
    description: draft.description,
    servings: draft.servings,
    ingredients: draft.ingredients.map(({ amount, name }) => ({ amount, name })),
    steps: draft.steps,
  };
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 6000,
    output_config: { effort: "low", format: betaZodOutputFormat(RevisedSchema) },
    system: PROMPT,
    messages: [
      {
        role: "user",
        content: `Opskriften nu (JSON):\n${JSON.stringify(current)}\n\nBeskeden: ${instruction}`,
      },
    ],
  });
  await recordAiUsage("voice-recipe", MODEL, response.usage);
  const revised = response.parsed_output;
  if (!revised) return null;

  // Emojis aren't Claude's job here: an ingredient keeps the one it had.
  const emojis = new Map(draft.ingredients.map((item) => [item.name.toLocaleLowerCase("da-DK"), item.emoji]));
  return {
    summary: revised.summary.trim().slice(0, 300),
    draft: {
      dish: revised.dish.trim().slice(0, 200) || draft.dish,
      description: revised.description.trim().slice(0, 1000),
      cookingTime: draft.cookingTime,
      servings: revised.servings && revised.servings > 0 && revised.servings <= 100 ? revised.servings : null,
      ingredients: revised.ingredients
        .map((item) => ({
          name: item.name.trim().slice(0, 120),
          amount: item.amount?.trim().slice(0, 60) || null,
          emoji: emojis.get(item.name.trim().toLocaleLowerCase("da-DK")) ?? null,
        }))
        .filter((item) => item.name)
        .slice(0, 60),
      steps: revised.steps.map((step) => step.trim().slice(0, 1000)).filter(Boolean).slice(0, 40),
    },
  };
}
