import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";
import type { OfferDto } from "@/lib/stores";

const { storeOffers } = schema;

// Sorting offer names is easy: the cheapest model. A week's ~1,000 offers cost well under a cent.
const MODEL = "claude-haiku-5-5";
/** Offers per request, so the answer stays short and a failure loses little. */
const BATCH = 400;

const SortSchema = z.object({
  /** The numbers of the offers that can go into a dinner. */
  dinner: z.array(z.number().int()),
});

export const SYSTEM_PROMPT = `Du får en nummereret liste over ugens tilbud i danske supermarkeder. Svar med numrene på de tilbud, der kan bruges som ingrediens i almindelig dansk aftensmad: kød, fisk, pålæg til madlavning, grøntsager, frugt til madlavning, kartofler, ris, pasta, brød til maden, mejeri (fløde, ost, mælk, æg), dåser og glas (tomater, bønner, tun), krydderier, saucer og fond.
Udelad det, der ikke bruges i aftensmad: drikkevarer (også vin, øl og sodavand), slik, kager, snacks, morgenmad, kaffe, te, frost-desserter, non-food (rengøring, personlig pleje, husholdning, legetøj, tøj) og kæledyrsmad.`;

/**
 * Only the offers that can go into a dinner, so meal prompts stay short (about a quarter of
 * all offers). Each offer is sorted once by Claude and the answer kept on the offer; if that
 * fails, all offers are used.
 */
export async function getDinnerOffers(offers: OfferDto[]): Promise<OfferDto[]> {
  if (offers.length === 0) return offers;
  try {
    const rows = await db
      .select({ id: storeOffers.id, dinner: storeOffers.dinner })
      .from(storeOffers)
      .where(inArray(storeOffers.id, offers.map((offer) => offer.id)));
    const sorted = new Map(rows.map((row) => [row.id, row.dinner]));

    const unsorted = offers.filter((offer) => sorted.get(offer.id) == null);
    for (let start = 0; start < unsorted.length; start += BATCH) {
      const batch = unsorted.slice(start, start + BATCH);
      const dinner = await sortBatch(batch);
      const yes = batch.filter((_, index) => dinner.has(index)).map((offer) => offer.id);
      const no = batch.filter((_, index) => !dinner.has(index)).map((offer) => offer.id);
      if (yes.length > 0) await db.update(storeOffers).set({ dinner: true }).where(inArray(storeOffers.id, yes));
      if (no.length > 0) await db.update(storeOffers).set({ dinner: false }).where(inArray(storeOffers.id, no));
      for (const id of yes) sorted.set(id, true);
      for (const id of no) sorted.set(id, false);
    }
    return offers.filter((offer) => sorted.get(offer.id) === true);
  } catch (error) {
    console.error("Sorting offers for dinner failed, using all:", error);
    return offers;
  }
}

async function sortBatch(batch: OfferDto[]): Promise<Set<number>> {
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: "low", format: betaZodOutputFormat(SortSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: batch
          .map((offer, index) => `${index}: ${offer.heading}${offer.quantity ? ` (${offer.quantity})` : ""}`)
          .join("\n"),
      },
    ],
  });
  await recordAiUsage("dinner-offers", MODEL, response.usage);
  if (!response.parsed_output) throw new Error(`No sorting (stop_reason: ${response.stop_reason})`);
  return new Set(response.parsed_output.dinner.filter((index) => index >= 0 && index < batch.length));
}
