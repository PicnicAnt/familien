import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { TAGS } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";

const { todoItems, todoLists } = schema;

/** Share tokens: 18 random bytes in base64url (see setListShared). */
export const shareToken = z.string().regex(/^[A-Za-z0-9_-]{24}$/);

/**
 * A shared list and its items, found by its share token, or null when the token is malformed
 * or no list is shared under it (sharing turned off). Public: no login needed.
 * Holds the reservers' names and guest hashes: map it through toPublicItems before it
 * reaches the browser.
 */
export async function getSharedList(token: string) {
  "use cache";
  cacheTag(TAGS.lists);
  if (!shareToken.safeParse(token).success) return null;

  const [list] = await db
    .select({ id: todoLists.id, name: todoLists.name, type: todoLists.type, eventDate: todoLists.eventDate })
    .from(todoLists)
    .where(eq(todoLists.shareToken, token))
    .limit(1);
  if (!list) return null;

  const items = await db
    .select({
      id: todoItems.id,
      text: todoItems.text,
      emoji: todoItems.emoji,
      isDone: todoItems.isDone,
      link: todoItems.link,
      linkCertified: todoItems.linkCertified,
      linkRating: todoItems.linkRating,
      linkReviews: todoItems.linkReviews,
      linkPriceOre: todoItems.linkPriceOre,
      linkPriceSource: todoItems.linkPriceSource,
      reservedBy: todoItems.reservedBy,
      reservedGuest: todoItems.reservedGuest,
      time: todoItems.time,
      note: todoItems.note,
      parentId: todoItems.parentId,
      responsible: todoItems.responsible,
    })
    .from(todoItems)
    .where(eq(todoItems.listId, list.id))
    .orderBy(asc(todoItems.isDone), asc(todoItems.sortOrder), desc(todoItems.completedAt), asc(todoItems.createdAt));
  return { ...list, items };
}

/** What a visitor of a shared list sees of an item. */
export type PublicItem = {
  id: string;
  text: string;
  emoji: string | null;
  isDone: boolean;
  /** Where the wish can be bought. */
  link: string | null;
  /** Whether the shop has the e-mærke, its stars there and its certificate page (see ListItemDto). */
  linkCertified: boolean | null;
  linkRating: number | null;
  linkReviews: string | null;
  linkPriceOre: number | null;
  linkPriceSource: string | null;
  reserved: boolean;
  /** The name this visitor reserved it under; null if someone else did, or nobody. */
  myReservation: string | null;
  /** Plans: when it happens, more about it, who does it, and whether this visitor took it. */
  time: string | null;
  note: string | null;
  /** Plans: the point in the programme it belongs to. */
  parentId: string | null;
  responsible: string[];
  takenByMe: boolean;
};

/** Leaves out who reserved what, except the visitor's own reservations. */
export function toPublicItems(
  items: NonNullable<Awaited<ReturnType<typeof getSharedList>>>["items"],
  guestHash: string | null,
): PublicItem[] {
  return items.map((item) => ({
    id: item.id,
    text: item.text,
    emoji: item.emoji,
    isDone: item.isDone,
    link: item.link,
    linkCertified: item.linkCertified,
    linkRating: item.linkRating,
    linkReviews: item.linkReviews,
    linkPriceOre: item.linkPriceOre,
    linkPriceSource: item.linkPriceSource,
    reserved: item.reservedBy !== null,
    myReservation: guestHash !== null && item.reservedGuest === guestHash ? item.reservedBy : null,
    time: item.time,
    note: item.note,
    parentId: item.parentId,
    responsible: item.responsible,
    takenByMe: guestHash !== null && item.reservedGuest === guestHash && item.responsible.length > 0,
  }));
}

const GUEST_COOKIE = "familien_guest";

const hashGuest = (id: string) => createHash("sha256").update(id).digest("hex");

/** The visitor's guest id from their cookie, hashed as stored in todo_items.reserved_guest. */
export async function getGuestHash(): Promise<string | null> {
  const id = (await cookies()).get(GUEST_COOKIE)?.value;
  return id && /^[A-Za-z0-9_-]{32}$/.test(id) ? hashGuest(id) : null;
}

/** Like getGuestHash, but gives the visitor a guest cookie first if they have none. Server actions only. */
export async function ensureGuestHash(): Promise<string> {
  const existing = await getGuestHash();
  if (existing) return existing;
  const id = randomBytes(24).toString("base64url");
  (await cookies()).set(GUEST_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/del",
    maxAge: 60 * 60 * 24 * 365,
  });
  return hashGuest(id);
}

/** The id of the list shared under the token, or null when it shares no list of that type. */
export async function sharedListId(token: string, type: "wishlist" | "plan"): Promise<string | null> {
  const [list] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(and(eq(todoLists.shareToken, token), eq(todoLists.type, type)))
    .limit(1);
  return list?.id ?? null;
}
