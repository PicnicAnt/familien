import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";
import { categoryKey } from "@/lib/grocery-sections";
import { getOffers, lastOfferSync, refreshOffers } from "@/lib/offers";
import { storeName, type OfferDto } from "@/lib/stores";

const { offerMatches } = schema;

const MODEL = "claude-haiku-5-5";
const MAX_MATCHES = 3;

const MatchSchema = z.object({
  items: z.array(
    z.object({
      index: z.number().int(),
      offers: z.array(z.number().int()),
    }),
  ),
});

const SYSTEM_PROMPT = `Du hjælper en dansk familie med at se, om varerne på deres indkøbsliste er på tilbud i denne uge.

Du får en liste over varer (skrevet i fritekst) og en liste over ugens tilbud fra Rema 1000, Netto, 365discount og Meny. Find for hver vare de tilbud, der er den samme slags vare, som familien mener.

- Match kun, når tilbuddet faktisk kan købes i stedet for varen. "mælk" matcher "Arla letmælk", men ikke "mælkechokolade". "hakket oksekød" matcher "hakket oksekød 8-12%", men ikke "hakket grisekød".
- Et tilbud med flere varer ("kyllingebryst eller hakket oksekød") matcher, hvis en af dem passer.
- Er varen meget generel ("kød", "frugt") eller passer intet, så giv en tom liste.
- Højst ${MAX_MATCHES} tilbud pr. vare, det bedste match først. Brug tilbuddenes index-numre.`;

/** Offers for each item text, keyed by categoryKey(text), cheapest first. Uses Claude for new texts. */
export async function getOfferMatches(texts: string[]): Promise<Map<string, OfferDto[]>> {
  const keys = [...new Set(texts.map(categoryKey).filter(Boolean))];
  const result = new Map<string, OfferDto[]>();
  if (keys.length === 0) return result;

  await refreshOffers();
  const [offers, syncedAt] = await Promise.all([getOffers(), lastOfferSync()]);
  if (offers.length === 0) return result;
  const offerById = new Map(offers.map((offer) => [offer.id, offer]));

  const cached = await db.select().from(offerMatches).where(inArray(offerMatches.key, keys));
  const matchedIds = new Map<string, string[]>();
  for (const row of cached) {
    if (!syncedAt || row.matchedAt >= syncedAt) matchedIds.set(row.key, row.offerIds);
  }

  const unknown = keys.filter((key) => !matchedIds.has(key));
  if (unknown.length > 0) {
    const fresh = await matchWithClaude(unknown, offers);
    const matchedAt = new Date();
    await db
      .insert(offerMatches)
      .values(unknown.map((key) => ({ key, offerIds: fresh.get(key) ?? [], matchedAt })))
      .onConflictDoUpdate({
        target: offerMatches.key,
        set: { offerIds: sql`excluded.offer_ids`, matchedAt: sql`excluded.matched_at` },
      });
    for (const key of unknown) matchedIds.set(key, fresh.get(key) ?? []);
  }

  for (const [key, ids] of matchedIds) {
    const found = ids
      .map((id) => offerById.get(id))
      .filter((offer): offer is OfferDto => offer !== undefined)
      // Catalogues sometimes list the same offer twice (e.g. "Café" and "Cafe").
      .filter((offer, index, all) => all.findIndex((other) => sameOffer(other, offer)) === index)
      .sort((a, b) => a.priceOre - b.priceOre);
    if (found.length > 0) result.set(key, found);
  }
  return result;
}

async function matchWithClaude(keys: string[], offers: OfferDto[]): Promise<Map<string, string[]>> {
  const offerLines = offers.map(
    (offer, index) =>
      `${index}: ${offer.heading}${offer.quantity ? ` (${offer.quantity})` : ""} – ${storeName(offer.storeId)}`,
  );
  const itemLines = keys.map((key, index) => `${index}: ${key}`);

  const response = await getClaude().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: "low", format: zodOutputFormat(MatchSchema) },
    system: [
      { type: "text", text: SYSTEM_PROMPT },
      // The offer list is the same for every call until offers change: cache it.
      { type: "text", text: `Ugens tilbud:\n${offerLines.join("\n")}`, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: `Varer:\n${itemLines.join("\n")}` }],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude declined to match offers");
  if (!response.parsed_output) {
    throw new Error(`Claude returned no usable result (stop_reason: ${response.stop_reason})`);
  }

  const result = new Map<string, string[]>();
  for (const { index, offers: offerIndexes } of response.parsed_output.items) {
    const key = keys[index];
    if (key === undefined) continue;
    const ids = offerIndexes
      .map((offerIndex) => offers[offerIndex]?.id)
      .filter((id): id is string => id !== undefined)
      .slice(0, MAX_MATCHES);
    result.set(key, ids);
  }
  return result;
}

function sameOffer(a: OfferDto, b: OfferDto): boolean {
  const name = (offer: OfferDto) =>
    categoryKey(offer.heading)
      .normalize("NFD")
      .replace(/[^\p{L}\p{N} ]/gu, "");
  return a.storeId === b.storeId && a.priceOre === b.priceOre && name(a) === name(b);
}
