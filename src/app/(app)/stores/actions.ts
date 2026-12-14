"use server";

import { changed } from "@/lib/cache-tags";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_ITEM_LENGTH } from "@/lib/list-types";
import { getMainShoppingListId, insertItems } from "@/lib/list-mutations";
import { refreshOffers } from "@/lib/offers";
import { estimateMissingNormalPrices } from "@/lib/offer-prices";
import { requireUser } from "@/lib/session";

/** Fetches all stores' offers again, ignoring the 12-hour cache. */
export async function refreshAllOffers(): Promise<void> {
  await requireUser();
  await refreshOffers({ force: true });
  await estimateMissingNormalPrices();
  changed("offers");
  revalidatePath("/stores");
}

/**
 * Fetches offers older than 12 hours (a few seconds, about twice a day). Called by the Tilbud
 * page after it shows, so the page itself never waits. Then estimates the normal price of
 * offers whose store doesn't give it. Returns whether anything changed.
 */
export async function refreshStaleOffers(): Promise<boolean> {
  await requireUser();
  const fetched = await refreshOffers();
  const priced = await estimateMissingNormalPrices();
  const changedAny = fetched || priced > 0;
  if (changedAny) changed("offers");
  return changedAny;
}

/**
 * Puts an offer on the family's shopping list. Returns where it went, so its text can be
 * changed afterwards (updateItemText), or null if there is no shopping list.
 */
export async function addOfferToShoppingList(text: string): Promise<{ listId: string; itemId: string } | null> {
  const user = await requireUser();
  const value = z.string().trim().min(1).max(MAX_ITEM_LENGTH).parse(text);
  const listId = await getMainShoppingListId();
  if (!listId) return null;
  // Already on the list: the existing item is the one whose text can be changed.
  const [itemId] = await insertItems(listId, [{ id: crypto.randomUUID(), text: value }], user.id);
  changed("lists");
  return { listId, itemId };
}
