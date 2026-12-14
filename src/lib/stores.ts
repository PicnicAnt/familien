/** The grocery stores whose offers the app follows. Offers come from Tjek (eTilbudsavis). */
/**
 * Offers are fetched for the family's local store of each chain, all in 9440 Aabybro.
 * The chains run national catalogues today, so this mostly changes nothing, but keeps
 * the offers right if a store has its own. Find store ids with Tjek's
 * /v2/stores?dealer_ids=<dealer>&r_lat=57.162&r_lng=9.731&order_by=distance.
 */
export const STORES = [
  // Aabybro Centret 2 C
  { id: "rema", name: "Rema 1000", tjekDealerId: "11deC", tjekStoreId: "XKCeSLUy", color: "#1e3a8a" },
  // Østergade 29-31
  { id: "netto", name: "Netto", tjekDealerId: "9ba51", tjekStoreId: "b25alJm", color: "#ca8a04" },
  // Passagen 70
  { id: "365", name: "365discount", tjekDealerId: "DWZE1w", tjekStoreId: "vuRws48VekEcC5v9bi7ds", color: "#dc2626" },
  // Aabybrocentret 12
  { id: "meny", name: "Meny", tjekDealerId: "267e1m", tjekStoreId: "dd9fWmD", color: "#15803d" },
] as const;

export type StoreId = (typeof STORES)[number]["id"];

export const storeName = (id: string) => STORES.find((store) => store.id === id)?.name ?? id;
export const storeColor = (id: string) =>
  STORES.find((store) => store.id === id)?.color ?? "#57534e";

/** Plain JSON shape of one offer, shared with the client. */
export type OfferDto = {
  id: string;
  storeId: string;
  heading: string;
  description: string;
  quantity: string | null;
  /** In øre, to avoid floating point. */
  priceOre: number;
  imageUrl: string | null;
  /** The tilbudsavis the offer is from, e.g. "Uge 51A". Null for offers fetched before this was stored. */
  catalogId: string | null;
  catalogLabel: string | null;
  runFrom: string;
  runTill: string;
  /** The price without the offer, in øre, when known (see store_offers.normal_ore). */
  beforeOre: number | null;
  /** True when beforeOre is Claude's estimate rather than the store's own price. */
  beforeEstimated: boolean;
};

/** How much an offer saves, in whole percent of the normal price; null when unknown or under 5 %. */
export function discountPercent(offer: Pick<OfferDto, "priceOre" | "beforeOre">): number | null {
  if (!offer.beforeOre || offer.beforeOre <= offer.priceOre) return null;
  const percent = Math.round((1 - offer.priceOre / offer.beforeOre) * 100);
  return percent >= 5 ? percent : null;
}

/** An offer matched to a shopping-list item, with Claude's estimate of its normal price. */
export type MatchedOffer = OfferDto & {
  /** Estimated price without the offer, in øre, or null if unknown. */
  normalOre: number | null;
};

const kroner = new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" });
export const formatPrice = (ore: number) => kroner.format(ore / 100);

/** Whole kroner without decimals, e.g. "39 kr" (29,95 becomes "30 kr"). */
export const formatKroner = (ore: number) => `${Math.round(ore / 100)} kr`;

/** "400 g" becomes "400g", "12 x 33 cl" becomes "12x33cl". */
function compactQuantity(quantity: string): string {
  return quantity.replace(/\s*x\s*/g, "x").replace(/(\d)\s+(?=[a-zA-Zæøå])/g, "$1");
}

const PERCENT = /\d+(?:[,.]\d+)?(?:\s*-\s*\d+(?:[,.]\d+)?)?\s*%/;

const words = (text: string) => text.toLocaleLowerCase("da-DK").match(/\p{L}{3,}/gu) ?? [];

/** How well a part of an offer name matches the item: summed shared word beginnings. */
function matchScore(part: string, itemText: string): number {
  const partWords = words(part);
  return words(itemText).reduce((score, word) => {
    let best = 0;
    for (const other of partWords) {
      let length = 0;
      while (length < word.length && word[length] === other[length]) length++;
      best = Math.max(best, length);
    }
    return score + (best >= 4 ? best : 0);
  }, 0);
}

/**
 * Fat percentage or similar grade, e.g. "8-12%". Offers like "kyllingebrystfilet eller
 * hakket oksekød 15-18%" cover several products: then the grade is only used when it
 * belongs to the part that matches `itemText` best.
 */
function grade(offer: OfferDto, itemText?: string): string | null {
  const parts = offer.heading.split(/\s+eller\s+|,\s*/i);
  let part = parts.find((candidate) => PERCENT.test(candidate));
  if (!part) return null;
  if (parts.length > 1) {
    if (!itemText) return null;
    const scores = parts.map((candidate) => matchScore(candidate, itemText));
    const best = Math.max(...scores);
    const winners = parts.filter((_, index) => scores[index] === best);
    if (best === 0 || winners.length !== 1) return null;
    part = winners[0];
  }
  return part.match(PERCENT)?.[0].replace(/\s+/g, "") ?? null;
}

/** Size and grade of an offer for a compact tag, e.g. "400g 8-12%", or null if unknown. */
export function offerDetail(offer: OfferDto, itemText?: string): string | null {
  const parts = [offer.quantity ? compactQuantity(offer.quantity) : null, grade(offer, itemText)].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join(" ") : null;
}
