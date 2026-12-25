import "server-only";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { fetchPage, readText } from "@/lib/fetch-page";
import { describeOffers, toIngredients } from "@/lib/meal-planner";
import { COOKING_MINUTES, type CookingTime, type MealDayDto, type MealIngredient, type MealRecipe } from "@/lib/meal-types";
import type { SavedRecipeDto } from "@/lib/recipes";
import type { OfferDto } from "@/lib/stores";
import { recordAiUsage } from "@/lib/ai-usage";
import { asArray, findNode, jsonBlocks, text } from "@/lib/structured-data";
import { haveIngredient, inventoryWords } from "@/lib/inventory-match";

// Finding a recipe page and rewriting a recipe are easy tasks: Haiku costs a fortieth of Opus.
// The recipe itself is read by the server from the page's structured data, so Claude never
// reads whole pages (Opus with page fetches cost about 0.45 $ a recipe).
const MODEL = "claude-haiku-5-5";
/** A server-side search turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 2;
/** Search results tried, best first, until one has a readable recipe. */
const MAX_CANDIDATES = 4;
/** Recipes offered to choose from ("Find opskrift på nettet"). */
export const WEB_OPTION_COUNT = 5;
/** Pages asked for when offering a choice: some have no readable recipe. */
const OPTION_CANDIDATES = 10;

const SearchSchema = z.object({
  /** Recipe pages from the search results, best first, copied exactly. Empty if none fit. */
  urls: z.array(z.string()),
});

const RecipeSchema = z.object({
  title: z.string(),
  description: z.string(),
  about: z.string(),
  ingredients: z.array(z.object({ name: z.string(), amount: z.string().nullable(), offerIndex: z.number().int().nullable() })),
  steps: z.array(z.string()),
  servings: z.string().nullable(),
});

export const SEARCH_PROMPT = `Du finder opskrifter på nettet til en ret, som en dansk familie skal have til aftensmad.

Søg med web_search (højst to søgninger, medmindre andet er sagt). Foretræk danske opskriftssider (fx valdemarsro.dk, arla.dk, madensverden.dk, dk-kogebogen.dk, alt.dk, nemlig.com) og opskrifter på dansk. Vælg opskrifter, der passer til retten og beskrivelsen (samme hovedingredienser og eventuelle variationer) og kan nås på den tid, der er til rådighed. Kun sider med selve opskriften, ikke samlesider, søgesider eller videoer.

Svar med urls: op til ${OPTION_CANDIDATES} adresser fra søgeresultaterne, den bedste først, gerne fra forskellige sider, kopieret nøjagtigt. Find aldrig selv på en adresse. Tom liste, hvis ingen passer.`;

export const ADAPT_PROMPT = `Du får en opskrift og skriver den til en dansk families madplan.

Svar:
- title: opskriftens titel, kort.
- description: én-to sætninger til madplanen om retten: hvad det er, og gerne hvilke ingredienser der er på tilbud. Følger familien en variation, så nævn den.
- about: én sætning om selve retten til familiens gemte opskrifter: hvad det er, og hvad den smager af eller serveres med. Den læses også om et år, så nævn ikke tilbud, priser, butikker, ugen eller hvem i familien der kan lide den.
- ingredients: opskriftens ingredienser, som de skal købes:
  name: skrevet som på en indkøbsliste, uden mængde (fx "hakket oksekød", "hakkede tomater", "spaghetti").
  amount: mængden fra opskriften (fx "500 g", "2 dåser", "1 stk."), eller null.
  Udelad basisvarer som salt, peber, olie, smør, mel, sukker og vand.
  Følger familien en variation fra beskrivelsen (fx en anden slags kød), så skriv ingrediensen efter variationen.
  offerIndex: index-nummeret på det tilbud, ingrediensen kan købes på (det billigste passende, gerne i samme butik som de andre tilbud), eller null, hvis ingen tilbud passer. Et tilbud passer kun, hvis det er den samme slags vare.
- steps: fremgangsmåden, så familien kan lave retten uden at åbne siden. Ét trin pr. punkt, i rækkefølge, skrevet kort og klart med dine egne ord på dansk, med opskriftens mængder, tider og temperaturer. Følger familien en variation fra beskrivelsen, så skriv trinene efter den.
- servings: hvor mange opskriften er til (fx "4 personer"), eller null.`;

/** `recipe` is null when the dish came from a saved recipe that has no web recipe. */
export type RecipeResult = {
  recipe: MealRecipe | null;
  ingredients: MealIngredient[] | null;
  /** A short description of the dish for the meal plan, written from the recipe. */
  description: string;
  /** The dish itself in a sentence, for Opskrifter: nothing about this week's offers. */
  about: string;
};

/** A recipe as read from a page or a saved recipe, before it is written for the family. */
type Source = {
  url: string | null;
  title: string;
  /** The recipe's own introduction, when it has one. */
  description?: string;
  ingredients: string[];
  steps: string[];
  servings: string | null;
  /** How long it takes in all, from the page's totalTime (or cook + prep time), when it says. */
  minutes?: number | null;
};

/**
 * A recipe for the day's dish, its ingredients tied to this week's offers.
 * - `known`: a recipe the family has saved for this dish is used, without searching.
 * - Otherwise Claude searches for recipe pages, and the server reads the first page with a
 *   recipe in its structured data (schema.org Recipe, which Danish recipe sites have).
 * Only URLs from the search results are used. Returns null if nothing was found.
 */
export async function findRecipe(
  day: MealDayDto,
  offers: OfferDto[],
  /** Recipes the family has seen and wants another than (for "Find en anden opskrift"). */
  exclude: string[] = [],
  known: SavedRecipeDto | null = null,
  /** What the family has at home: a recipe that uses some of it is preferred. */
  inventory: string[] = [],
): Promise<RecipeResult | null> {
  if (known) {
    const source: Source = {
      url: known.recipe?.url ?? null,
      title: known.recipe?.title ?? known.dish,
      description: known.description,
      ingredients: known.ingredients.map((item) => [item.amount, item.name].filter(Boolean).join(" ")),
      steps: known.recipe?.steps ?? [],
      servings: known.recipe?.servings ?? null,
    };
    return adapt(day, source, offers);
  }

  const candidates = (await searchRecipes(day, exclude, inventory)).slice(0, MAX_CANDIDATES);
  for (const url of candidates) {
    const source = await readRecipePage(url);
    if (source) return adapt(day, source, offers);
  }
  if (candidates.length === 0) return null;
  // No page had a readable recipe: link the best one, without ingredients or steps.
  console.warn("Recipe search: no structured recipe on", candidates);
  return { recipe: { url: candidates[0], title: day.dish, steps: [], servings: null }, ingredients: null, description: "", about: "" };
}

/** A web recipe to choose from: read from its page, not yet written for the family. */
export type WebRecipeOption = {
  url: string;
  title: string;
  /** The site's name, e.g. "valdemarsro.dk". */
  site: string;
  servings: string | null;
  ingredientCount: number;
};

/**
 * Up to ${WEB_OPTION_COUNT} recipes from the web for the day's dish, best first, each one a page
 * with a readable recipe. One search; the pages are read by the server, in parallel.
 */
export async function findRecipeOptions(day: MealDayDto, exclude: string[] = [], inventory: string[] = []): Promise<WebRecipeOption[]> {
  const candidates = await searchRecipes(day, exclude, inventory, true);
  const sources = await Promise.all(candidates.map((url) => readRecipePage(url)));
  console.info(`Recipe options for "${day.dish}": ${candidates.length} pages, ${sources.filter(Boolean).length} readable`);
  return sources
    .filter((source): source is Source & { url: string } => !!source?.url)
    .slice(0, WEB_OPTION_COUNT)
    .map((source) => ({
      url: source.url,
      title: source.title.slice(0, 200),
      site: new URL(source.url).hostname.replace(/^www\./, ""),
      servings: source.servings,
      ingredientCount: source.ingredients.length,
    }));
}

/** An ingredient of a "Tøm køleskabet" recipe, and whether the family has it. */
export type FridgeIngredient = { name: string; have: boolean; fresh: boolean };

/** A recipe found by "Tøm køleskabet": a web recipe, with its ingredients checked against Inventar. */
export type FridgeRecipeOption = WebRecipeOption & { ingredients: FridgeIngredient[]; freshUsed: number; haveCount: number };

/**
 * "Tøm køleskabet": recipes from the web for the day that use as many as possible of the fresh
 * things at home (`fresh`: what keeps only a short while). Each recipe's ingredients are checked
 * against everything on Inventar; those using the most fresh things come first, then those the
 * family has the most for.
 */
export async function findFridgeRecipeOptions(day: MealDayDto, fresh: string[], inventory: string[]): Promise<FridgeRecipeOption[]> {
  // Five to choose from, as elsewhere: many pages have no readable recipe, so one more
  // search (for other pages) when the first gives too few.
  const tried: string[] = [];
  const sources: (Source & { url: string })[] = [];
  for (let round = 0; round < 2 && sources.length < WEB_OPTION_COUNT; round++) {
    const candidates = await searchRecipes({ ...day, dish: "", description: "" }, tried, inventory, true, fresh);
    if (candidates.length === 0) break;
    tried.push(...candidates);
    const read = await Promise.all(candidates.map((url) => readRecipePage(url)));
    sources.push(...read.filter((source): source is Source & { url: string } => !!source?.url));
  }
  console.info(`Fridge recipes: ${tried.length} pages, ${sources.length} readable`);
  const freshWords = inventoryWords(fresh);
  const haveWords = inventoryWords(inventory);
  return sources
    .map((source) => {
      const ingredients = source.ingredients.map((line) => {
        const name = ingredientName(line);
        return { name, have: haveIngredient(name, haveWords), fresh: haveIngredient(name, freshWords) };
      });
      return {
        url: source.url,
        title: source.title.slice(0, 200),
        site: new URL(source.url).hostname.replace(/^www\./, ""),
        servings: source.servings,
        ingredientCount: ingredients.length,
        ingredients,
        freshUsed: ingredients.filter((item) => item.fresh).length,
        haveCount: ingredients.filter((item) => item.have).length,
      };
    })
    .sort((a, b) => b.freshUsed - a.freshUsed || b.haveCount / b.ingredientCount - a.haveCount / a.ingredientCount)
    .slice(0, WEB_OPTION_COUNT);
}

/**
 * An ingredient line without its amount and notes: "500 g hakket oksekød" is "hakket oksekød",
 * "2 fed hvidløg, finthakket" is "fed hvidløg", "Æg til pensling" is "Æg" … close enough to compare with Inventar.
 */
function ingredientName(line: string): string {
  const name = line
    .replace(/\(.*?\)/g, " ")
    .split(/[,;:]| - |\s(?:til|eller|evt\.?)\s/i)[0]
    .replace(/^[\d½¼¾⅓⅔.,/\-–\s]+/, "")
    .replace(/^(ca\.?|g|gram|kg|dl|l|ml|cl|stk\.?|spsk\.?|tsk\.?|dåser?|bundt|knivspids|pk\.?|pakker?|skiver?|håndfuld)\s+/i, "")
    .trim();
  return (name || line.trim()).slice(0, 80);
}

/** A recipe from the web as a saved recipe: what "Tilføj fra link" and the web search on Opskrifter save. */
export type WebRecipe = {
  dish: string;
  description: string;
  cookingTime: CookingTime;
  ingredients: MealIngredient[];
  recipe: MealRecipe;
};

/**
 * A page's recipe, read by the server and written for the family (own words, Danish), to be
 * saved under Opskrifter. Null when the page has no readable recipe.
 */
export async function readWebRecipe(url: string): Promise<WebRecipe | null> {
  const source = await readRecipePage(url);
  if (!source?.url) return null;
  const day: MealDayDto = {
    date: "",
    dish: source.title,
    description: "",
    cookingTime: "normal",
    absentMemberIds: [],
    ingredients: [],
    recipe: null,
  };
  const result = await adapt(day, source, [], true);
  if (!result?.recipe) return null;
  const title = source.title.trim().slice(0, 200) || result.recipe.title;
  return {
    dish: title,
    description: result.description,
    cookingTime: cookingTimeFor(source.minutes ?? null),
    ingredients: result.ingredients ?? [],
    recipe: { ...result.recipe, title },
  };
}

/** The page's time as one of the app's cooking times; "Normal" when it doesn't say. */
function cookingTimeFor(minutes: number | null): CookingTime {
  if (!minutes) return "normal";
  return minutes <= 30 ? "quick" : minutes <= 60 ? "normal" : "long";
}

/** Minutes in an ISO 8601 duration ("PT1H30M" is 90), or null. */
function minutesOf(value: unknown): number | null {
  const match = typeof value === "string" ? value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i) : null;
  if (!match) return null;
  const total = Number(match[1] ?? 0) * 1440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return total > 0 ? total : null;
}

const sumMinutes = (a: number | null, b: number | null) => (a || b ? (a ?? 0) + (b ?? 0) : null);

/** The chosen web recipe, read from its page and written for the family. */
export async function adaptWebRecipe(day: MealDayDto, url: string, offers: OfferDto[]): Promise<RecipeResult | null> {
  const source = await readRecipePage(url);
  const result = source ? await adapt(day, source, offers) : null;
  // Named as it was shown in the choice, the page's own title.
  const title = source?.title.trim().slice(0, 200);
  return result?.recipe && title ? { ...result, recipe: { ...result.recipe, title } } : result;
}

function timeFor(day: MealDayDto) {
  return day.cookingTime === "long" ? "god tid" : `højst ${COOKING_MINUTES[day.cookingTime] ?? 45} minutter`;
}

/** Recipe pages from a web search, best first, each one from the search results. */
async function searchRecipes(
  day: MealDayDto,
  exclude: string[],
  inventory: string[],
  /** Offering a choice: as many different recipes as can be found, from different sites. */
  many = false,
  /** "Tøm køleskabet": no dish yet; recipes that use these fresh things. */
  use: string[] = [],
): Promise<string[]> {
  const request = [
    use.length > 0
      ? `Ret: vælg selv. Familien vil tømme køleskabet: find aftensretter, der bruger så mange som muligt af disse friske varer, som skal bruges snart: ${use.join("; ")}. Søg efter de vigtigste af dem sammen (fx kødet eller fisken med noget af grøntsagerne), og find forskellige slags retter.`
      : `Ret: ${day.dish}`,
    many
      ? `Familien vil vælge selv: find helst ${OPTION_CANDIDATES} forskellige opskrifter, fra forskellige sider. Søg gerne igen for at finde flere.`
      : null,
    day.description ? `Beskrivelse: ${day.description}` : null,
    // A search from Opskrifter is for no day: any time will do.
    day.date ? `Tid: ${timeFor(day)}` : null,
    exclude.length > 0
      ? `Familien vil have en anden opskrift end disse, så vælg ikke dem eller andre fra samme side:\n${exclude.join("\n")}`
      : null,
    inventory.length > 0
      ? `Familien har allerede derhjemme: ${inventory.join("; ")}. Er flere opskrifter lige gode, så vælg den, der bruger flest af dem.`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: BetaMessageParam[] = [{ role: "user", content: request }];
  const searched = new Set<string>();
  const excluded = new Set(exclude.map(normalizeUrl).filter(Boolean));
  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const response = await getClaude().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: "low", format: betaZodOutputFormat(SearchSchema) },
      cache_control: { type: "ephemeral" },
      // The version without dynamic filtering: newer ones run searches through code
      // execution, which takes many more turns and tokens.
      tools: [
        { type: "web_search_20250305", name: "web_search", max_uses: many ? 3 : 2, user_location: { type: "approximate", country: "DK" } },
      ],
      system: SEARCH_PROMPT,
      messages,
    });
    await recordAiUsage("find-recipe", MODEL, response.usage);
    collectUrls(response.content, searched);

    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    const urls = (response.parsed_output?.urls ?? [])
      .map((url) => ({ url: url.trim(), key: normalizeUrl(url) }))
      .filter(({ key }) => key && searched.has(key) && !excluded.has(key))
      .map(({ url }) => url);
    if (urls.length === 0) console.warn("Recipe search: none chosen", { dish: day.dish, searched: [...searched] });
    return [...new Set(urls)].slice(0, OPTION_CANDIDATES);
  }
  return [];
}

/** Writes the recipe for the family (variation, own words) and ties its ingredients to offers. */
async function adapt(
  day: MealDayDto,
  source: Source,
  offers: OfferDto[],
  /** Saved under Opskrifter, for no day: a plain description, without offers or variations. */
  forRecipes = false,
): Promise<RecipeResult | null> {
  const request = [
    forRecipes
      ? "Opskriften gemmes i familiens opskrifter, ikke til en bestemt dag. description: én-to sætninger om retten (hvad det er, hvad den smager af, hvad den serveres med). Nævn ikke tilbud, variationer eller madplanen."
      : `Ret i madplanen: ${day.dish}`,
    day.description ? `Beskrivelse: ${day.description}` : null,
    "",
    `Opskrift: ${source.title}`,
    source.description ? `Opskriftens beskrivelse: ${source.description}` : null,
    source.servings ? `Til: ${source.servings}` : null,
    `Ingredienser:\n${source.ingredients.map((line) => `- ${line}`).join("\n")}`,
    source.steps.length > 0 ? `Fremgangsmåde:\n${source.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}` : "Fremgangsmåde: ingen (steps er så en tom liste).",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: "low", format: betaZodOutputFormat(RecipeSchema) },
    system: [
      { type: "text", text: ADAPT_PROMPT },
      // Same offers for every call this week: cache them.
      { type: "text", text: `Ugens tilbud:\n${describeOffers(offers)}`, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: request }],
  });
  await recordAiUsage("find-recipe", MODEL, response.usage);
  const written = response.parsed_output;
  if (!written) return null;

  const ingredients = toIngredients(written.ingredients, offers);
  const steps = written.steps.map((step) => step.trim().slice(0, 1000)).filter(Boolean).slice(0, 30);
  return {
    recipe: source.url
      ? {
          url: source.url,
          title: (written.title.trim() || source.title).slice(0, 200),
          steps,
          servings: written.servings?.trim().slice(0, 60) || source.servings,
        }
      : null,
    ingredients: ingredients.length > 0 ? ingredients : null,
    description: written.description.trim().slice(0, 600),
    about: written.about.trim().slice(0, 600),
  };
}

/**
 * The recipe in a page's structured data (JSON-LD schema.org Recipe), or null when the page
 * can't be fetched or has none with ingredients.
 */
export async function readRecipePage(url: string): Promise<Source | null> {
  let html: string;
  try {
    const { response } = await fetchPage(url, {
      timeout: 8000,
      headers: { "user-agent": "Mozilla/5.0 (compatible; Familien/1.0)", accept: "text/html" },
    });
    if (!response.ok) return null;
    html = await readText(response);
  } catch {
    return null;
  }
  return fromJsonLd(html, url) ?? fromMicrodata(html, url);
}

/** A schema.org Recipe object anywhere in the page: in a JSON-LD script or the page's own data. */
function fromJsonLd(html: string, url: string): Source | null {
  for (const data of jsonBlocks(html, "Recipe")) {
    const recipe = findNode(data, "Recipe");
    if (!recipe) continue;
    const ingredients = asArray(recipe.recipeIngredient).map(text).filter(Boolean);
    if (ingredients.length < 2) continue;
    return {
      ...source(url, text(recipe.name), ingredients, instructions(recipe.recipeInstructions), asArray(recipe.recipeYield).map(text).find(Boolean) ?? null),
      description: text(recipe.description).slice(0, 600),
      minutes: minutesOf(recipe.totalTime) ?? sumMinutes(minutesOf(recipe.prepTime), minutesOf(recipe.cookTime)),
    };
  }
  return null;
}

/** A recipe marked up with itemprop attributes (Valdemarsro and other WordPress sites). */
function fromMicrodata(html: string, url: string): Source | null {
  const ingredients = [...html.matchAll(/<(\w+)[^>]*itemprop=["']recipeIngredient["'][^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => text(m[2]))
    .filter(Boolean);
  if (ingredients.length < 2) return null;
  const steps = [...html.matchAll(/<(\w+)[^>]*itemprop=["']recipeInstructions["'][^>]*>([\s\S]*?)<\/(?:div|ol|ul|section)>/gi)].flatMap(
    (m) => m[2].split(/<\/p>|<br\s*\/?>|<\/li>/i).map(text).filter(Boolean),
  );
  const title =
    // The recipe's heading: the first itemprop="name" is often the publisher's.
    text(html.match(/<h[1-3][^>]*itemprop=["']name["'][^>]*>([^<]*)</i)?.[1]) ||
    text(html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)/i)?.[1]);
  const yieldText = text(html.match(/itemprop=["']recipeYield["'][^>]*>([^<]*)</i)?.[1]) || null;
  return source(url, title, ingredients, steps, yieldText);
}

function source(url: string, title: string, ingredients: string[], steps: string[], yieldText: string | null): Source {
  return {
    url,
    title: title || url,
    ingredients: ingredients.slice(0, 60),
    steps: steps.slice(0, 40),
    servings: yieldText ? (/^\d+$/.test(yieldText) ? `${yieldText} personer` : yieldText) : null,
  };
}

type Node = Record<string, unknown>;

/** Steps from recipeInstructions: a string, HowToSteps, or HowToSections of steps. */
function instructions(value: unknown): string[] {
  return asArray(value).flatMap((item): string[] => {
    if (typeof item === "string") return item.split(/\n+/).map(text).filter(Boolean);
    if (item && typeof item === "object") {
      const node = item as Node;
      if (node.itemListElement) return instructions(node.itemListElement);
      const step = text(node.text ?? node.name);
      return step ? [step] : [];
    }
    return [];
  });
}

/** Remembers the URLs the web search returned. */
function collectUrls(content: BetaContentBlock[], searched: Set<string>) {
  for (const block of content) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const result of block.content) {
        const url = normalizeUrl(result.url);
        if (url) searched.add(url);
      }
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
