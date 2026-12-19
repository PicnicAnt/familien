import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { formatWeekday } from "@/lib/dates";
import { COOKING_MINUTES, type MealDayDto, type MealIngredient } from "@/lib/meal-types";
import { formatPrice, storeName, type OfferDto } from "@/lib/stores";
import { recordAiUsage } from "@/lib/ai-usage";

/**
 * Everyday dinners, family rules and offers: Sonnet does this as well as Opus at half the
 * price. The offers are only those that can go into a dinner (see getDinnerOffers).
 */
const MODEL = "claude-sonnet-5-5";

/** Dishes only: the ingredients come from the recipe that is found for each one afterwards. */
const MealSchema = z.object({
  meals: z.array(
    z.object({
      date: z.string(),
      dish: z.string(),
      description: z.string(),
    }),
  ),
});

/** Several dishes for one day, the most fitting first. */
const OptionsSchema = z.object({
  options: z.array(z.object({ dish: z.string(), description: z.string() })),
});

/** How many dishes Foreslå ret offers for one day. */
export const OPTION_COUNT = 5;

const IngredientsSchema = z.object({
  description: z.string(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      offerIndex: z.number().int().nullable(),
    }),
  ),
});

/** What to buy, for findIngredients (suggestions leave it to the recipe). */
export const INGREDIENT_RULES = `ingredients: det, der skal købes. name skrives som på en indkøbsliste, uden mængder (fx "kyllingebryst", "ris", "karry"). Udelad basisvarer som salt, peber, olie, smør, mel og sukker.
offerIndex: index-nummeret på det tilbud, ingrediensen kan købes på (det billigste passende, gerne i samme butik som de andre tilbud), eller null, hvis ingen tilbud passer. Et tilbud passer kun, hvis det er den samme slags vare.`;

export type Person = {
  id: string;
  name: string;
  role: "adult" | "child";
  foodAvoids: string;
  foodLikes: string;
  favoriteDishes: string;
};

export type Suggestion = {
  date: string;
  dish: string;
  description: string;
  ingredients: MealIngredient[];
};

export const SYSTEM_PROMPT = `Du er madplanlægger for en dansk familie og foreslår aftensmad til de dage, du bliver bedt om.

Sådan vælger du retter:
- Alle, der er hjemme den dag, skal kunne spise retten. Overhold det, de enkelte ikke spiser, nøjagtigt, også undtagelserne (fx "ikke svinekød, undtagen medisterpølse"). Er det ikke muligt med én ret, så vælg en ret, hvor en lille variation løser det, og skriv variationen i beskrivelsen.
- Tag hensyn til det, de hjemmeværende kan lide, og til børnene. Livretter må gerne komme med en gang imellem.
- Hold dig inden for tiden for hver dag (forberedelse plus tilberedning).
- Brug ugens tilbud, især på varer, der normalt er dyre (kød, fisk, ost). Tilbud gælder kun i deres periode.
- Brug gerne det, familien har derhjemme (står i forespørgslen), især friske varer, så de bliver brugt. Det må ikke gå ud over de andre regler.
- Variér: ikke samme ret eller samme hovedingrediens flere dage i træk, og aldrig en ret, familien har fået de sidste to uger.
- Almindelig dansk hverdagsmad, som en travl familie kan lave. Ingen eksotiske ingredienser, der er svære at skaffe.

For hver dag:
- dish: rettens navn, kort (fx "Kylling i karry med ris").
- description: én-to sætninger: hvad det er, hvorfor den passer (fx tilbud), og en eventuel variation for en person.
Skriv ikke ingredienser: de kommer fra den opskrift, der findes til retten bagefter.`;

function describePeople(people: Person[]): string {
  return people
    .map((person) => {
      const lines = [`${person.name} (${person.role === "child" ? "barn" : "voksen"})`];
      if (person.foodAvoids) lines.push(`  Spiser ikke: ${person.foodAvoids}`);
      if (person.foodLikes) lines.push(`  Kan godt lide: ${person.foodLikes}`);
      if (person.favoriteDishes) lines.push(`  Livretter: ${person.favoriteDishes}`);
      return lines.join("\n");
    })
    .join("\n");
}

function describeDay(day: MealDayDto, people: Person[]): string {
  const home = people.filter((person) => !day.absentMemberIds.includes(person.id));
  const minutes = COOKING_MINUTES[day.cookingTime];
  const time =
    day.cookingTime === "long" ? "god tid (op til et par timer)" : `højst ${minutes} minutter`;
  return `- ${day.date} (${formatWeekday(day.date)}): hjemme: ${home.map((p) => p.name).join(", ")}. Tid: ${time}.`;
}

/**
 * Asks Claude for a dinner for each of `days`. Throws if the request fails or is declined.
 * `otherDishes` are dishes already planned or eaten recently, to avoid repeating them.
 */
type DinnerRequest = {
  days: MealDayDto[];
  people: Person[];
  offers: OfferDto[];
  otherDishes: string[];
  /** Dishes the family asked to replace: suggest something clearly different. */
  rejectedDishes?: string[];
  /** The family's saved recipes and their stars (1-5, null = not rated). */
  savedRecipes?: { dish: string; rating: number | null }[];
  /** What the family has at home (the inventory lists). */
  inventory?: string[];
};

/** The request text: the days, then what to avoid and prefer. */
function describeRequest(
  intro: string,
  { days, people, otherDishes, rejectedDishes = [], savedRecipes = [], inventory = [] }: DinnerRequest,
): string {
  const liked = savedRecipes.filter((recipe) => recipe.rating === null || recipe.rating >= 3);
  const disliked = savedRecipes.filter((recipe) => recipe.rating !== null && recipe.rating <= 2);
  return [
    intro,
    ...days.map((day) => describeDay(day, people)),
    "",
    otherDishes.length > 0
      ? `Spist de sidste to uger eller allerede planlagt. Foreslå ikke nogen af dem igen, heller ikke under et andet navn eller som en lille variation: ${otherDishes.join("; ")}`
      : "Ingen andre retter planlagt endnu.",
    ...(liked.length > 0
      ? [
          "",
          `Familiens gemte opskrifter (stjerner ud af 5). Foreslå gerne en af dem en gang imellem, helst dem med flest stjerner, og skriv så retten med nøjagtig samme navn:\n${liked
            .sort((a, b) => (b.rating ?? 3) - (a.rating ?? 3))
            .map((recipe) => `- ${recipe.dish}${recipe.rating ? ` (${recipe.rating})` : ""}`)
            .join("\n")}`,
        ]
      : []),
    ...(disliked.length > 0
      ? ["", `Familien kunne ikke lide disse, så foreslå dem ikke: ${disliked.map((recipe) => recipe.dish).join("; ")}`]
      : []),
    ...(inventory.length > 0
      ? ["", `Familien har allerede derhjemme: ${inventory.join("; ")}. Vælg gerne retter, der bruger nogle af dem.`]
      : []),
    ...(rejectedDishes.length > 0
      ? [
          "",
          `Familien vil have noget andet end: ${rejectedDishes.join("; ")}. Foreslå en tydeligt anden ret (ikke bare en variation af den samme).`,
        ]
      : []),
  ].join("\n");
}

export async function suggestDinners(input: DinnerRequest): Promise<Suggestion[]> {
  const { days, people, offers } = input;
  const request = describeRequest("Foreslå aftensmad til disse dage:", input);
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // If a safety classifier declines, the API retries on a suitable fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(MealSchema) },
    system: systemBlocks(people, offers),
    messages: [{ role: "user", content: request }],
  });
  await recordAiUsage("suggest-meals", MODEL, response.usage);

  if (response.stop_reason === "refusal") throw new Error("Claude declined to plan meals");
  if (!response.parsed_output) {
    throw new Error(`Claude returned no usable plan (stop_reason: ${response.stop_reason})`);
  }

  const wanted = new Set(days.map((day) => day.date));
  return response.parsed_output.meals
    .filter((meal) => wanted.has(meal.date) && meal.dish.trim())
    .map((meal) => ({
      date: meal.date,
      dish: meal.dish.trim().slice(0, 120),
      description: meal.description.trim().slice(0, 600),
      ingredients: [],
    }));
}

/**
 * Asks Claude for OPTION_COUNT different dinners for one day, the most fitting first, for the
 * family to choose from. Throws if the request fails or is declined.
 */
export async function suggestDinnerOptions(input: DinnerRequest): Promise<{ dish: string; description: string }[]> {
  const { people, offers } = input;
  const request = describeRequest(
    `Giv ${OPTION_COUNT} forskellige forslag til aftensmad til denne dag, så familien kan vælge. Ranger dem: det forslag, der passer bedst (til reglerne, tilbuddene og det, familien har derhjemme), først. Gør dem tydeligt forskellige (ikke samme hovedingrediens to gange). Her er description kun én kort sætning (højst 15 ord): hvorfor retten passer, fx et tilbud eller noget, familien har derhjemme, og en eventuel variation for en person.`,
    input,
  );
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // If a safety classifier declines, the API retries on a suitable fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(OptionsSchema) },
    system: systemBlocks(people, offers),
    messages: [{ role: "user", content: request }],
  });
  await recordAiUsage("suggest-meals", MODEL, response.usage);

  if (response.stop_reason === "refusal") throw new Error("Claude declined to suggest dinners");
  if (!response.parsed_output) {
    throw new Error(`Claude returned no usable suggestions (stop_reason: ${response.stop_reason})`);
  }
  return response.parsed_output.options
    .filter((option) => option.dish.trim())
    .map((option) => ({ dish: option.dish.trim().slice(0, 120), description: option.description.trim().slice(0, 600) }));
}

/**
 * Finds what to buy for a dish the family typed themselves, tied to this week's offers.
 * Returns a short description too. Throws if the request fails or is declined.
 */
export async function findIngredients({
  day,
  people,
  offers,
}: {
  day: MealDayDto;
  people: Person[];
  offers: OfferDto[];
}): Promise<{ description: string; ingredients: MealIngredient[] }> {
  const request = [
    `Familien har selv valgt retten "${day.dish}" til denne dag:`,
    describeDay(day, people),
    "",
    "Foreslå ikke en anden ret. Find det, der skal købes til netop denne ret, og skriv description som én sætning om retten og eventuelle tilbud, den kan bruge. Nævn en variation, hvis nogen af de hjemmeværende ikke kan spise retten som den er.",
    "",
    INGREDIENT_RULES,
  ].join("\n");

  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // A narrow task: low effort keeps the wait short.
    output_config: { effort: "low", format: betaZodOutputFormat(IngredientsSchema) },
    system: systemBlocks(people, offers),
    messages: [{ role: "user", content: request }],
  });
  await recordAiUsage("find-ingredients", MODEL, response.usage);

  if (response.stop_reason === "refusal") throw new Error("Claude declined to find ingredients");
  if (!response.parsed_output) {
    throw new Error(`Claude returned no ingredients (stop_reason: ${response.stop_reason})`);
  }
  return {
    description: response.parsed_output.description.trim().slice(0, 600),
    ingredients: toIngredients(response.parsed_output.ingredients, offers),
  };
}

/** The same system prompt for suggestions and ingredient lookups, so the offers stay cached. */
function systemBlocks(people: Person[], offers: OfferDto[]) {
  return [
    { type: "text" as const, text: SYSTEM_PROMPT },
    { type: "text" as const, text: `Familien:\n${describePeople(people)}` },
    // Same offers for every call this week: cache them.
    {
      type: "text" as const,
      text: `Ugens tilbud:\n${describeOffers(offers)}`,
      cache_control: { type: "ephemeral" as const },
    },
  ];
}

/**
 * One short line per offer, numbered, for prompts that tie ingredients to offers: the dates
 * only when the offer starts later than today.
 */
export function describeOffers(offers: OfferDto[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const day = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
  return offers
    .map((offer, index) => {
      const from = offer.runFrom.slice(0, 10);
      const period = from > today ? `${day(from)}-${day(offer.runTill.slice(0, 10))}` : `til ${day(offer.runTill.slice(0, 10))}`;
      return `${index}: ${offer.heading}${offer.quantity ? ` (${offer.quantity})` : ""}, ${storeName(offer.storeId)}, ${formatPrice(offer.priceOre)}, ${period}`;
    })
    .join("\n");
}

export function toIngredients(
  items: { name: string; amount?: string | null; offerIndex: number | null }[],
  offers: OfferDto[],
): MealIngredient[] {
  return uniqueIngredients(
    items.map((item) => {
      const offer = item.offerIndex === null ? undefined : offers[item.offerIndex];
      return {
        name: item.name.trim(),
        amount: item.amount?.trim() || null,
        offer: offer
          ? {
              storeId: offer.storeId,
              heading: offer.heading,
              quantity: offer.quantity,
              priceOre: offer.priceOre,
            }
          : null,
        onList: false,
      };
    }),
  );
}

function uniqueIngredients(items: MealIngredient[]): MealIngredient[] {
  const seen = new Set<string>();
  return items
    .filter((item) => {
      const key = item.name.toLocaleLowerCase("da-DK");
      if (!item.name || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 25);
}
