import "server-only";
import type {
  BetaContentBlock,
  BetaMessageParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { COOKING_MINUTES, type MealDayDto } from "@/lib/meal-types";

const MODEL = "claude-opus-5-5";
/** A server-side search turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 3;

const RecipeSchema = z.object({
  /** The URL of the chosen recipe, copied exactly from a search result, or null. */
  url: z.string().nullable(),
  /** The recipe's title, e.g. "Spaghetti med kødsovs". */
  title: z.string(),
});

const SYSTEM_PROMPT = `Du finder én god opskrift på nettet til en ret, som en dansk familie skal have til aftensmad.

- Søg efter opskriften. Foretræk danske opskriftssider (fx valdemarsro.dk, arla.dk, madensverden.dk, dk-kogebogen.dk, alt.dk, nemlig.com) og opskrifter på dansk.
- Vælg en opskrift, der passer til retten og beskrivelsen (samme hovedingredienser og eventuelle variationer) og kan nås på den tid, der er til rådighed.
- Vælg en side med selve opskriften, ikke en samleside, en søgeside eller en video.
- url: kopiér adressen nøjagtigt fra et søgeresultat. Find aldrig selv på en adresse. Brug null, hvis du ikke fandt en passende opskrift.
- title: opskriftens titel, kort.`;

export type Recipe = { url: string; title: string };

/**
 * Searches the web for a recipe for the day's dish. Returns null if none was found.
 * Only URLs that appeared in the search results are accepted, so a made-up link can't slip through.
 */
export async function findRecipe(day: MealDayDto): Promise<Recipe | null> {
  const time =
    day.cookingTime === "long"
      ? "god tid"
      : `højst ${COOKING_MINUTES[day.cookingTime] ?? 45} minutter`;
  const request = [
    `Ret: ${day.dish}`,
    day.description ? `Beskrivelse: ${day.description}` : null,
    day.ingredients.length > 0
      ? `Planlagte ingredienser: ${day.ingredients.map((item) => item.name).join(", ")}`
      : null,
    `Tid: ${time}`,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: BetaMessageParam[] = [{ role: "user", content: request }];
  const seenUrls = new Map<string, string>();

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const response = await getClaude().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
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
      ],
      system: SYSTEM_PROMPT,
      messages,
    });

    collectResultUrls(response.content, seenUrls);

    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (response.stop_reason === "refusal") throw new Error("Claude declined to find a recipe");

    const chosen = response.parsed_output;
    if (!chosen?.url) return null;
    const url = normalizeUrl(chosen.url);
    if (!url || !seenUrls.has(url)) return null;
    return { url: chosen.url.trim(), title: (chosen.title.trim() || seenUrls.get(url)!).slice(0, 200) };
  }
  return null;
}

/** Remembers every URL the web search returned, with its page title. */
function collectResultUrls(content: BetaContentBlock[], seen: Map<string, string>) {
  for (const block of content) {
    if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) continue;
    for (const result of block.content) {
      const url = normalizeUrl(result.url);
      if (url) seen.set(url, result.title);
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
