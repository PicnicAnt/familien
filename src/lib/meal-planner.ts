import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { formatWeekday } from "@/lib/dates";
import { COOKING_MINUTES, type MealDayDto, type MealIngredient } from "@/lib/meal-types";
import { formatPrice, storeName, type OfferDto } from "@/lib/stores";

/** Meal planning is a judgement-heavy task, run about once a week: use the most capable default model. */
const MODEL = "claude-opus-5-5";

const MealSchema = z.object({
  meals: z.array(
    z.object({
      date: z.string(),
      dish: z.string(),
      description: z.string(),
      ingredients: z.array(
        z.object({
          name: z.string(),
          offerIndex: z.number().int().nullable(),
        }),
      ),
    }),
  ),
});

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

const SYSTEM_PROMPT = `Du er madplanlægger for en dansk familie og foreslår aftensmad til de dage, du bliver bedt om.

Sådan vælger du retter:
- Alle, der er hjemme den dag, skal kunne spise retten. Overhold det, de enkelte ikke spiser, nøjagtigt, også undtagelserne (fx "ikke svinekød, undtagen medisterpølse"). Er det ikke muligt med én ret, så vælg en ret, hvor en lille variation løser det, og skriv variationen i beskrivelsen.
- Tag hensyn til det, de hjemmeværende kan lide, og til børnene. Livretter må gerne komme med en gang imellem.
- Hold dig inden for tiden for hver dag (forberedelse plus tilberedning).
- Brug ugens tilbud, især på varer, der normalt er dyre (kød, fisk, ost). Tilbud gælder kun i deres periode.
- Variér: ikke samme ret eller samme hovedingrediens flere dage i træk, og undgå retter fra de seneste uger.
- Almindelig dansk hverdagsmad, som en travl familie kan lave. Ingen eksotiske ingredienser, der er svære at skaffe.

For hver dag:
- dish: rettens navn, kort (fx "Kylling i karry med ris").
- description: én-to sætninger: hvad det er, hvorfor den passer (fx tilbud), og en eventuel variation for en person.
- ingredients: det, der skal købes. name skrives som på en indkøbsliste, uden mængder (fx "kyllingebryst", "ris", "karry"). Udelad basisvarer som salt, peber, olie, smør, mel og sukker.
  offerIndex: index-nummeret på det tilbud, ingrediensen kan købes på (det billigste passende, gerne i samme butik som de andre tilbud), eller null, hvis ingen tilbud passer. Et tilbud passer kun, hvis det er den samme slags vare.`;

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
export async function suggestDinners({
  days,
  people,
  offers,
  otherDishes,
  rejectedDishes = [],
}: {
  days: MealDayDto[];
  people: Person[];
  offers: OfferDto[];
  otherDishes: string[];
  /** Dishes the family asked to replace: suggest something clearly different. */
  rejectedDishes?: string[];
}): Promise<Suggestion[]> {
  const offerLines = offers.map(
    (offer, index) =>
      `${index}: ${offer.heading}${offer.quantity ? ` (${offer.quantity})` : ""} – ${storeName(offer.storeId)}, ${formatPrice(offer.priceOre)}, ${offer.runFrom.slice(0, 10)} til ${offer.runTill.slice(0, 10)}`,
  );

  const request = [
    `Foreslå aftensmad til disse dage:`,
    ...days.map((day) => describeDay(day, people)),
    "",
    otherDishes.length > 0
      ? `Allerede planlagt eller spist for nylig (undgå gentagelser): ${otherDishes.join("; ")}`
      : "Ingen andre retter planlagt endnu.",
    ...(rejectedDishes.length > 0
      ? [
          "",
          `Familien vil have noget andet end: ${rejectedDishes.join("; ")}. Foreslå en tydeligt anden ret (ikke bare en variation af den samme).`,
        ]
      : []),
  ].join("\n");

  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // If a safety classifier declines, the API retries on a suitable fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(MealSchema) },
    system: [
      { type: "text", text: SYSTEM_PROMPT },
      { type: "text", text: `Familien:\n${describePeople(people)}` },
      // Same offers for every call this week: cache them.
      {
        type: "text",
        text: `Ugens tilbud:\n${offerLines.join("\n")}`,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [{ role: "user", content: request }],
  });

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
      ingredients: uniqueIngredients(
        meal.ingredients.map((item) => {
          const offer = item.offerIndex === null ? undefined : offers[item.offerIndex];
          return {
            name: item.name.trim(),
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
      ),
    }));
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
