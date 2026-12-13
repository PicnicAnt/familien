import type { MatchedOffer } from "@/lib/stores";

/** A second store is only suggested for a list at least this long… */
export const TWO_STORES_MIN_ITEMS = 15;
/** …and only if it saves at least this much more (in øre) than shopping in one store. */
export const TWO_STORES_MIN_EXTRA_SAVING_ORE = 50_00;

export type StoreSaving = {
  storeId: string;
  /** Estimated saving in øre if everything on offer there is bought there. */
  saving: number;
  /** Number of list items on offer in this store. */
  items: number;
};

export type Recommendation = {
  /** One or two stores, best first. Empty if nothing on the list is on offer. */
  stores: string[];
  /** Estimated saving in øre when shopping in `stores`. */
  saving: number;
  items: number;
  perStore: StoreSaving[];
};

/** Estimated saving of one offer; offers without a normal-price estimate count as 0. */
const savingOf = (offer: MatchedOffer) =>
  offer.normalOre === null ? 0 : Math.max(0, offer.normalOre - offer.priceOre);

/** The best saving per item in each store: item index → store → saving. */
function bestPerItem(itemOffers: MatchedOffer[][]): Map<string, number>[] {
  return itemOffers.map((offers) => {
    const best = new Map<string, number>();
    for (const offer of offers) {
      best.set(offer.storeId, Math.max(best.get(offer.storeId) ?? 0, savingOf(offer)));
    }
    return best;
  });
}

function savingIn(perItem: Map<string, number>[], stores: string[]) {
  let saving = 0;
  let items = 0;
  for (const best of perItem) {
    const values = stores.map((store) => best.get(store)).filter((value) => value !== undefined);
    if (values.length === 0) continue;
    items++;
    saving += Math.max(...values);
  }
  return { saving, items };
}

/**
 * Where to shop: the store with the biggest estimated saving on this list. Two stores are
 * suggested only when the list is long and the second store adds a big extra saving.
 */
export function recommendStores(itemOffers: MatchedOffer[][], openItemCount: number): Recommendation {
  const perItem = bestPerItem(itemOffers);
  const storeIds = [...new Set(itemOffers.flat().map((offer) => offer.storeId))];
  const perStore = storeIds
    .map((storeId) => ({ storeId, ...savingIn(perItem, [storeId]) }))
    .sort((a, b) => b.saving - a.saving || b.items - a.items);

  const best = perStore[0];
  if (!best) return { stores: [], saving: 0, items: 0, perStore };

  let result: Recommendation = {
    stores: [best.storeId],
    saving: best.saving,
    items: best.items,
    perStore,
  };

  if (openItemCount >= TWO_STORES_MIN_ITEMS) {
    for (let i = 0; i < storeIds.length; i++) {
      for (let j = i + 1; j < storeIds.length; j++) {
        const pair = [storeIds[i], storeIds[j]];
        const { saving, items } = savingIn(perItem, pair);
        if (
          saving - best.saving >= TWO_STORES_MIN_EXTRA_SAVING_ORE &&
          saving > result.saving
        ) {
          const ordered = pair.sort(
            (a, b) =>
              (perStore.find((s) => s.storeId === b)?.saving ?? 0) -
              (perStore.find((s) => s.storeId === a)?.saving ?? 0),
          );
          result = { stores: ordered, saving, items, perStore };
        }
      }
    }
  }
  return result;
}
