"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { MAX_RESERVER_NAME_LENGTH } from "@/lib/list-types";
import { ensureGuestHash, getGuestHash, shareToken, sharedListId } from "@/lib/shared-lists";

const { todoItems } = schema;

/*
 * The only things a visitor of a shared list can change, without a login: reserving a wish
 * on a shared wish list or taking a task nobody has on a shared plan, and undoing their own.
 * Each action touches the reservation columns (or who does the task) of one open item on that
 * list, and nothing else.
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

  const listId = await sharedListId(parsed.data.token, "wishlist");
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

  const listId = await sharedListId(parsed.data.token, "wishlist");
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

/** "Jeg tager den": puts the visitor's name on a task nobody has. */
export async function takeTask(token: string, itemId: string, name: string): Promise<ReserveResult> {
  const parsed = input.safeParse({ token, itemId });
  const visitor = reserverName.safeParse(name);
  if (!parsed.success || !visitor.success) return { ok: false };

  const listId = await sharedListId(parsed.data.token, "plan");
  if (!listId) return { ok: false };

  const guest = await ensureGuestHash();
  const rows = await db
    .update(todoItems)
    .set({ responsible: [visitor.data], reservedGuest: guest })
    .where(
      and(
        eq(todoItems.id, parsed.data.itemId),
        eq(todoItems.listId, listId),
        eq(todoItems.isDone, false),
        // The programme is the family's.
        isNull(todoItems.time),
        // Someone else may have been quicker.
        sql`cardinality(${todoItems.responsible}) = 0`,
      ),
    )
    .returning({ id: todoItems.id });

  changed("lists");
  refresh();
  return { ok: rows.length > 0 };
}

/** Takes the visitor's name off a task they took themselves, as long as the family hasn't changed who does it. */
export async function giveBackTask(token: string, itemId: string): Promise<ReserveResult> {
  const parsed = input.safeParse({ token, itemId });
  if (!parsed.success) return { ok: false };

  const listId = await sharedListId(parsed.data.token, "plan");
  const guest = await getGuestHash();
  if (!listId || !guest) return { ok: false };

  const rows = await db
    .update(todoItems)
    .set({ responsible: [], reservedGuest: null })
    .where(
      and(
        eq(todoItems.id, parsed.data.itemId),
        eq(todoItems.listId, listId),
        eq(todoItems.isDone, false),
        eq(todoItems.reservedGuest, guest),
      ),
    )
    .returning({ id: todoItems.id });

  changed("lists");
  refresh();
  return { ok: rows.length > 0 };
}
