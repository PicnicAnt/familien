"use server";

import { changed } from "@/lib/cache-tags";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_ITEM_LENGTH } from "@/lib/list-types";
import { getMainShoppingListId, insertItems } from "@/lib/list-mutations";
import { refreshOffers } from "@/lib/offers";
import { requireUser } from "@/lib/session";

/** Fetches all stores' offers again, ignoring the 12-hour cache. */
export async function refreshAllOffers(): Promise<void> {
  await requireUser();
  await refreshOffers({ force: true });
  changed("offers");
  revalidatePath("/stores");
}

/** Puts an offer on the family's shopping list. Returns false if there is no shopping list. */
export async function addOfferToShoppingList(text: string): Promise<boolean> {
  const user = await requireUser();
  const value = z.string().trim().min(1).max(MAX_ITEM_LENGTH).parse(text);
  const listId = await getMainShoppingListId();
  if (!listId) return false;
  await insertItems(listId, [{ id: crypto.randomUUID(), text: value }], user.id);
  changed("lists");
  return true;
}
