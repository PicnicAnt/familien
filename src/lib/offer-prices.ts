import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";
import { storeName } from "@/lib/stores";
import { recordAiUsage } from "@/lib/ai-usage";

const { storeOffers } = schema;

const MODEL = "claude-haiku-5-5";
/** Offers per Claude call, and calls at a time. */
const BATCH = 100;
const PARALLEL = 4;
/** An estimate more than this many times the offer price is more likely a misread pack. */
const MAX_RATIO = 4;

const EstimateSchema = z.object({
  prices: z.array(z.object({ index: z.number().int(), normalPrice: z.number().nullable() })),
});

export const SYSTEM_PROMPT = `Du skønner normalpriser for danske dagligvaretilbud.

For hvert tilbud får du varen, pakningen, butikken og tilbudsprisen. Giv dit bedste skøn over, hvad præcis den samme vare og pakning normalt koster i kroner uden tilbud i den butik.

- Brug din viden om danske dagligvarepriser. Tilbud er typisk 10-50 % under normalprisen.
- Gælder tilbuddet flere varianter eller varer ("kyllingebryst eller hakket oksekød"), så skøn for en typisk af dem.
- Brug null, hvis du ikke har et rimeligt bud, fx når pakningen er uklar.
- Brug tilbuddenes index-numre.`;

/** Only one run at a time on this server: the Tilbud page asks on every visit. */
let running: Promise<number> | null = null;

/**
 * Estimates the normal price of current offers that have neither the store's own price nor an
 * earlier estimate. Returns how many offers got a price. Never throws: a failed batch is tried
 * again next time.
 */
export function estimateMissingNormalPrices(): Promise<number> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run(): Promise<number> {
  const offers = await db
    .select({
      id: storeOffers.id,
      storeId: storeOffers.storeId,
      heading: storeOffers.heading,
      description: storeOffers.description,
      quantity: storeOffers.quantity,
      priceOre: storeOffers.priceOre,
    })
    .from(storeOffers)
    .where(and(isNull(storeOffers.normalSource), gte(storeOffers.runTill, new Date())));
  if (offers.length === 0) return 0;

  const batches: (typeof offers)[] = [];
  for (let start = 0; start < offers.length; start += BATCH) batches.push(offers.slice(start, start + BATCH));

  let priced = 0;
  for (let start = 0; start < batches.length; start += PARALLEL) {
    const results = await Promise.all(batches.slice(start, start + PARALLEL).map(estimateBatch));
    priced += results.reduce((sum, count) => sum + count, 0);
  }
  return priced;
}

async function estimateBatch(
  offers: { id: string; storeId: string; heading: string; description: string; quantity: string | null; priceOre: number }[],
): Promise<number> {
  try {
    const lines = offers.map(
      (offer, index) =>
        `${index}: ${offer.heading}${offer.quantity ? ` (${offer.quantity})` : ""} – ${storeName(offer.storeId)}, tilbudspris ${offer.priceOre / 100} kr${offer.description ? `. ${offer.description.replace(/\s+/g, " ").slice(0, 120)}` : ""}`,
    );
    const response = await getClaude().messages.parse({
      model: MODEL,
      max_tokens: 6000,
      output_config: { effort: "low", format: zodOutputFormat(EstimateSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: `Tilbud:\n${lines.join("\n")}` }],
    });
    await recordAiUsage("offer-prices", MODEL, response.usage);
    if (!response.parsed_output) throw new Error(`no usable result (stop_reason: ${response.stop_reason})`);

    const estimates = new Map<number, number | null>();
    for (const { index, normalPrice } of response.parsed_output.prices) estimates.set(index, normalPrice);

    const priced: { id: string; normalOre: number }[] = [];
    const none: string[] = [];
    offers.forEach((offer, index) => {
      const kroner = estimates.get(index);
      const normalOre = typeof kroner === "number" && Number.isFinite(kroner) ? Math.round(kroner * 100) : null;
      // Not above the offer price, or implausibly far above it: no discount to show.
      if (normalOre !== null && normalOre > offer.priceOre && normalOre <= offer.priceOre * MAX_RATIO) {
        priced.push({ id: offer.id, normalOre });
      } else {
        none.push(offer.id);
      }
    });

    // Only rows still without a price: a store price that arrived meanwhile wins.
    await Promise.all(
      priced.map(({ id, normalOre }) =>
        db
          .update(storeOffers)
          .set({ normalOre, normalSource: "estimate" })
          .where(and(eq(storeOffers.id, id), isNull(storeOffers.normalSource))),
      ),
    );
    if (none.length > 0) {
      await db
        .update(storeOffers)
        .set({ normalSource: "none" })
        .where(and(inArray(storeOffers.id, none), isNull(storeOffers.normalSource)));
    }
    return priced.length;
  } catch (error) {
    console.error("Estimating normal prices failed:", error);
    return 0;
  }
}
