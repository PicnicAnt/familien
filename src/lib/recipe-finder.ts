import "server-only";
import type {
  BetaContentBlock,
  BetaMessageParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { describeOffers, toIngredients } from "@/lib/meal-planner";
import {
  COOKING_MINUTES,
  type MealDayDto,
  type MealIngredient,
  type MealRecipe,
} from "@/lib/meal-types";
import type { OfferDto } from "@/lib/stores";
import { recordAiUsage } from "@/lib/ai-usage";

const MODEL = "claude-opus-5-5";
/** A server-side search/fetch turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 3;

const RecipeSchema = z.object({
  /** The URL of the chosen recipe, copied exactly from a search result, or null. */
  url: z.string().nullable(),
  /** The recipe's title, e.g. "Spaghetti med kødsovs". */
  title: z.string(),
  /** What to buy, read from the recipe page. Empty if the page couldn't be read. */
  ingredients: z.array(
    z.object({
      name: z.string(),
      amount: z.string().nullable(),
      offerIndex: z.number().int().nullable(),
    }),
  ),
  /** The method, one step per entry. Empty if the page couldn't be read. */
  steps: z.array(z.string()),
  /** How many the recipe is for, e.g. "4 personer", or null. */
  servings: z.string().nullable(),
});

const SYSTEM_PROMPT = `Du finder én god opskrift på nettet til en ret, som en dansk familie skal have til aftensmad, og læser ingredienserne og fremgangsmåden fra den.

1. Søg efter opskriften med web_search. Foretræk danske opskriftssider (fx valdemarsro.dk, arla.dk, madensverden.dk, dk-kogebogen.dk, alt.dk, nemlig.com) og opskrifter på dansk.
   Vælg en opskrift, der passer til retten og beskrivelsen (samme hovedingredienser og eventuelle variationer) og kan nås på den tid, der er til rådighed.
   Vælg en side med selve opskriften, ikke en samleside, en søgeside eller en video.
2. Hent den valgte side med web_fetch og læs ingredienslisten og fremgangsmåden. Kan siden ikke hentes, eller har den ingen ingrediensliste, så vælg en anden opskrift.

Svar:
- url: kopiér adressen nøjagtigt fra søgeresultatet. Find aldrig selv på en adresse. Brug null, hvis du ikke fandt en passende opskrift.
- title: opskriftens titel, kort.
- ingredients: opskriftens ingredienser, som de skal købes:
  name: skrevet som på en indkøbsliste, uden mængde (fx "hakket oksekød", "hakkede tomater", "spaghetti").
  amount: mængden fra opskriften (fx "500 g", "2 dåser", "1 stk."), eller null.
  Udelad basisvarer som salt, peber, olie, smør, mel, sukker og vand.
  Følger familien en variation fra beskrivelsen (fx en anden slags kød), så skriv ingrediensen efter variationen.
  offerIndex: index-nummeret på det tilbud, ingrediensen kan købes på (det billigste passende, gerne i samme butik som de andre tilbud), eller null, hvis ingen tilbud passer. Et tilbud passer kun, hvis det er den samme slags vare.
- steps: fremgangsmåden fra opskriften, så familien kan lave retten uden at åbne siden. Ét trin pr. punkt, i rækkefølge, skrevet kort og klart med dine egne ord på dansk, med de mængder, tider og temperaturer, opskriften angiver. Følger familien en variation fra beskrivelsen, så skriv trinene efter den. Tom liste, hvis siden ikke kunne læses.
- servings: hvor mange opskriften er til (fx "4 personer"), eller null.`;

export type RecipeResult = { recipe: MealRecipe; ingredients: MealIngredient[] | null };

/**
 * Searches the web for a recipe for the day's dish and reads its ingredients, tied to this
 * week's offers. Returns null if no recipe was found. Only URLs that appeared in the search
 * results are accepted, so a made-up link can't slip through; ingredients are only used when
 * that page was actually fetched.
 */
export async function findRecipe(
  day: MealDayDto,
  offers: OfferDto[],
  /** Recipes the family has seen and wants another than (for "Find en anden opskrift"). */
  exclude: string[] = [],
): Promise<RecipeResult | null> {
  const time =
    day.cookingTime === "long"
      ? "god tid"
      : `højst ${COOKING_MINUTES[day.cookingTime] ?? 45} minutter`;
  const request = [
    `Ret: ${day.dish}`,
    day.description ? `Beskrivelse: ${day.description}` : null,
    `Tid: ${time}`,
    exclude.length > 0
      ? `Familien vil have en anden opskrift end disse, så vælg ikke dem eller andre fra samme side:\n${exclude.join("\n")}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: BetaMessageParam[] = [{ role: "user", content: request }];
  const searched = new Map<string, string>();
  const fetched = new Set<string>();

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const response = await getClaude().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If a safety classifier declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(RecipeSchema) },
      tools: [
        {
          type: "web_search_20260318",
          name: "web_search",
          max_uses: 4,
          user_location: { type: "approximate", country: "DK" },
        },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: 3, max_content_tokens: 20000 },
      ],
      system: [
        { type: "text", text: SYSTEM_PROMPT },
        // Same offers for every call this week: cache them.
        {
          type: "text",
          text: `Ugens tilbud:\n${describeOffers(offers)}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages,
    });
    await recordAiUsage("find-recipe", MODEL, response.usage);

    collectUrls(response.content, searched, fetched);

    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (response.stop_reason === "refusal") throw new Error("Claude declined to find a recipe");

    const chosen = response.parsed_output;
    if (!chosen?.url) {
      console.warn("Recipe search: none chosen", { dish: day.dish, stop: response.stop_reason, searched: [...searched.keys()] });
      return null;
    }
    const url = normalizeUrl(chosen.url);
    if (!url || !(searched.has(url) || fetched.has(url))) {
      console.warn("Recipe search: URL not from the results", { url: chosen.url, searched: [...searched.keys()], fetched: [...fetched] });
      return null;
    }
    if (exclude.some((other) => normalizeUrl(other) === url)) return null;

    const read = fetched.has(url);
    const ingredients = read ? toIngredients(chosen.ingredients, offers) : [];
    return {
      recipe: {
        url: chosen.url.trim(),
        title: (chosen.title.trim() || searched.get(url) || chosen.url).slice(0, 200),
        steps: read
          ? chosen.steps.map((step) => step.trim().slice(0, 1000)).filter(Boolean).slice(0, 30)
          : [],
        servings: read ? chosen.servings?.trim().slice(0, 60) || null : null,
      },
      ingredients: ingredients.length > 0 ? ingredients : null,
    };
  }
  return null;
}

/** Remembers the URLs the web search returned (with titles) and the pages that were fetched. */
function collectUrls(content: BetaContentBlock[], searched: Map<string, string>, fetched: Set<string>) {
  for (const block of content) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const result of block.content) {
        const url = normalizeUrl(result.url);
        if (url) searched.set(url, result.title);
      }
    }
    if (block.type === "web_fetch_tool_result" && block.content.type === "web_fetch_result") {
      const url = normalizeUrl(block.content.url);
      if (url) fetched.add(url);
    }
  }
}

/** http(s) URLs only, compared without trailing slash or fragment. */
function normalizeUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}
