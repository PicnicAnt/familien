/** The grocery stores whose offers the app follows. Offers come from Tjek (eTilbudsavis). */
export const STORES = [
  // Pinned to REMA 1000 Aabybro Centret (9440 Aabybro). Rema runs one national catalogue today,
  // so this changes nothing yet, but keeps the offers right if prices ever vary by store.
  { id: "rema", name: "Rema 1000", tjekDealerId: "11deC", tjekStoreId: "XKCeSLUy", color: "#1e3a8a" },
  { id: "netto", name: "Netto", tjekDealerId: "9ba51", color: "#ca8a04" },
  { id: "365", name: "365discount", tjekDealerId: "DWZE1w", color: "#dc2626" },
  { id: "meny", name: "Meny", tjekDealerId: "267e1m", color: "#15803d" },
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
  runFrom: string;
  runTill: string;
};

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
