"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { MAX_RESERVER_NAME_LENGTH } from "@/lib/list-types";
import { ensureGuestHash, getGuestHash, shareToken, sharedWishlistId } from "@/lib/shared-lists";

const { todoItems } = schema;

/*
 * The only things a visitor of a shared list can change, without a login: reserving a wish
 * on a shared wish list, and undoing their own reservation. Each action touches the three
 * reservation columns of one open item on that list, and nothing else.
 */

const input = z.object({
  token: shareToken,
  itemId: z.uuid(),
});

const reserverName = z
  .string()
  // No control characters or line breaks.
  .transform((value) => value.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1).max(MAX_RESERVER_NAME_LENGTH));

export type ReserveResult = { ok: boolean };

export async function reserveWish(token: string, itemId: string, name: string): Promise<ReserveResult> {
  const parsed = input.safeParse({ token, itemId });
  const reserver = reserverName.safeParse(name);
  if (!parsed.success || !reserver.success) return { ok: false };

  const listId = await sharedWishlistId(parsed.data.token);
  if (!listId) return { ok: false };

  const guest = await ensureGuestHash();
  const rows = await db
    .update(todoItems)
    .set({ reservedBy: reserver.data, reservedAt: new Date(), reservedGuest: guest })
    .where(
      and(
        eq(todoItems.id, parsed.data.itemId),
        eq(todoItems.listId, listId),
        eq(todoItems.isDone, false),
        // Someone else may have been quicker.
        isNull(todoItems.reservedAt),
      ),
    )
    .returning({ id: todoItems.id });

  changed("lists");
  refresh();
  return { ok: rows.length > 0 };
}

export async function undoReservation(token: string, itemId: string): Promise<ReserveResult> {
  const parsed = input.safeParse({ token, itemId });
  if (!parsed.success) return { ok: false };

  const listId = await sharedWishlistId(parsed.data.token);
  const guest = await getGuestHash();
  if (!listId || !guest) return { ok: false };

  const rows = await db
    .update(todoItems)
    .set({ reservedBy: null, reservedAt: null, reservedGuest: null })
    .where(
      and(
        eq(todoItems.id, parsed.data.itemId),
        eq(todoItems.listId, listId),
        // Only the visitor who reserved it.
        eq(todoItems.reservedGuest, guest),
      ),
    )
    .returning({ id: todoItems.id });

  changed("lists");
  refresh();
  return { ok: rows.length > 0 };
}
