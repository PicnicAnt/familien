"use server";

import { changed } from "@/lib/cache-tags";
import { and, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LIST_ICONS } from "@/components/list-icons";
import { getItemInfo } from "@/lib/categorize";
import { db, schema } from "@/lib/db";
import { categoryKey, sectionRank } from "@/lib/grocery-sections";
import { itemKey, splitAmount } from "@/lib/item-amount";
import {
  LIST_TYPE_ICON,
  MAX_ITEM_LENGTH,
  MAX_LINK_LENGTH,
  isShopLink,
  linkDomain,
  parseLink,
  MAX_LIST_NAME_LENGTH,
  type ListItemDto,
} from "@/lib/list-types";
import { insertItems, isGroceryList, isShoppingList, knownEmojis, nextSortOrder } from "@/lib/list-mutations";
import { listExists, queryListItems } from "@/lib/lists";
import { getOfferMatches } from "@/lib/offer-matching";
import { lookUpShop, rememberedShop, type ShopTrust } from "@/lib/emaerket";
import { findWishShop } from "@/lib/wish-shop-finder";
import { readPagePrice } from "@/lib/page-price";
import type { MatchedOffer } from "@/lib/stores";
import { requireUser } from "@/lib/session";
import { aiToken, wasCancelled } from "@/lib/ai-work";
import { planListChange, type ListVoiceChange } from "@/lib/list-voice";

const { listItemHistory, listItemTicks, todoItems, todoLists } = schema;

const uuid = z.uuid();
const itemText = z.string().trim().min(1).max(MAX_ITEM_LENGTH);
/** An http(s) link, as typed ("saxo.com/x" is taken as https://saxo.com/x). */
const wishLink = z
  .string()
  .max(MAX_LINK_LENGTH)
  .transform((value) => parseLink(value) ?? "")
  .pipe(z.url({ protocol: /^https?$/ }).max(MAX_LINK_LENGTH));
const listName = z.string().trim().min(1).max(MAX_LIST_NAME_LENGTH);
const listType = z.enum(["shopping", "todo", "wishlist", "inventory", "plan"]);

/** Every item action checks the user and the list, and returns the list's fresh items. */
async function withList(
  listId: string,
  mutate: (listId: string, userId: string) => Promise<void>,
): Promise<ListItemDto[]> {
  const user = await requireUser();
  const id = uuid.parse(listId);
  if (!(await listExists(id))) {
    throw new Error("List not found");
  }
  await mutate(id, user.id);
  changed("lists");
  return queryListItems(id);
}

/**
 * Adds items to a list. An item that is already on the list is skipped;
 * one that was ticked off earlier is put back on the list instead of duplicated.
 */
export async function addItems(
  listId: string,
  items: { id: string; text: string }[],
): Promise<ListItemDto[]> {
  const parsed = z
    .array(z.object({ id: uuid, text: itemText, link: wishLink.nullish() }))
    .min(1)
    .max(100)
    .parse(items);
  return withList(listId, async (id, userId) => {
    // Links are only for wishes.
    const keepLinks = (await listTypeOf(id)) === "wishlist";
    await insertItems(id, parsed.map((item) => ({ ...item, link: keepLinks ? item.link : null })), userId);
    // A wish written with its link gets the shop's e-mærke when we know it already.
    for (const item of parsed) {
      if (!keepLinks || !item.link) continue;
      const known = await rememberedShop(item.link);
      if (!known) continue;
      await db
        .update(todoItems)
        .set(trustColumns(known))
        .where(and(eq(todoItems.id, item.id), eq(todoItems.listId, id), eq(todoItems.link, item.link)));
    }
  });
}

/** Sets or clears (null) where a wish can be bought. Wish lists only. */
export async function setItemLink(listId: string, itemId: string, link: string | null): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const value = link === null ? null : wishLink.parse(link);
  return withList(listId, async (list) => {
    if ((await listTypeOf(list)) !== "wishlist") throw new Error("Links are only for wish lists");
    // A link set by hand gets the shop's e-mærke when we know it already; else it is
    // looked up after (lookUpLinkShops), like its price (lookUpLinkPrice), so saving stays quick.
    const known = value ? await rememberedShop(value) : null;
    await db
      .update(todoItems)
      .set({
        link: value,
        ...trustColumns(known),
        linkPriceOre: null,
        linkPriceSource: null,
      })
      .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
  });
}

/**
 * Reads the price on a wish's link (typed by hand) and saves it, if the link is still the same.
 * Null when no price was found or the link changed meanwhile.
 */
export async function lookUpLinkPrice(listId: string, itemId: string, link: string): Promise<ListItemDto[] | null> {
  try {
    // Before anything is fetched, not only when it is saved: an action can be called by anyone.
    await requireUser();
    const id = uuid.parse(itemId);
    const value = wishLink.parse(link);
    const price = await readPagePrice(value);
    if (price === null) return null;
    let saved = false;
    const items = await withList(listId, async (list) => {
      const updated = await db
        .update(todoItems)
        .set({ linkPriceOre: price, linkPriceSource: null })
        .where(and(eq(todoItems.id, id), eq(todoItems.listId, list), eq(todoItems.link, value)))
        .returning({ id: todoItems.id });
      saved = updated.length > 0;
    });
    return saved ? items : null;
  } catch (error) {
    console.error("Looking up the link's price failed:", error);
    return null;
  }
}

/** Shops looked up at e-mærket in one go; the rest follow the next time the list is opened. */
const MAX_SHOP_LOOKUPS = 8;

/** What is saved on a wish about its link's shop. */
const trustColumns = (trust: ShopTrust | null) => ({
  linkCertified: trust?.certified ?? null,
  linkRating: trust?.rating ?? null,
  linkReviews: trust?.certificateUrl ?? null,
});

/**
 * Looks up whether the open wishes' shops have the e-mærke, and saves it. Shops already saved are
 * included: one can lose its certificate, and asking again costs nothing until what we remember
 * is old. Null when there was nothing new.
 */
export async function lookUpLinkShops(listId: string): Promise<ListItemDto[] | null> {
  try {
    await requireUser();
    const list = uuid.parse(listId);
    if ((await listTypeOf(list)) !== "wishlist") return null;
    const wishes = await db
      .select({ link: todoItems.link, linkCertified: todoItems.linkCertified, linkRating: todoItems.linkRating, linkReviews: todoItems.linkReviews })
      .from(todoItems)
      .where(and(eq(todoItems.listId, list), eq(todoItems.isDone, false), isNotNull(todoItems.link)));
    // One lookup per shop, however many wishes link to it.
    const shops = Map.groupBy(
      wishes.filter((wish) => isShopLink(wish.link!)),
      (wish) => linkDomain(wish.link!),
    );
    let lookups = 0;
    const found = await Promise.all(
      [...shops.values()].map(async (group) => {
        const link = group[0].link!;
        const known = await rememberedShop(link);
        if (!known && ++lookups > MAX_SHOP_LOOKUPS) return null;
        const trust = known ?? (await lookUpShop(link));
        if (!trust) return null;
        const columns = trustColumns(trust);
        const stale = group.filter(
          (wish) =>
            wish.linkCertified !== columns.linkCertified || wish.linkRating !== columns.linkRating || wish.linkReviews !== columns.linkReviews,
        );
        return stale.length > 0 ? { links: stale.map((wish) => wish.link!), columns } : null;
      }),
    );
    const updates = found.filter((entry) => entry !== null);
    if (updates.length === 0) return null;
    return await withList(listId, async (id) => {
      for (const { links, columns } of updates) {
        await db
          .update(todoItems)
          .set(columns)
          .where(and(eq(todoItems.listId, id), inArray(todoItems.link, links)));
      }
    });
  } catch (error) {
    console.error("Looking up the shops failed:", error);
    return null;
  }
}

/** `vague`: the wish fits several products, so the link is PriceRunner's search for it. */
export type FindWishLinkResult =
  | { ok: true; items: ListItemDto[]; vague: boolean }
  | { ok: false; reason: "none" | "error" | "stopped" };

/**
 * "Find side": Claude looks the wish up on PriceRunner and sets the wish's link to the cheapest
 * shop with the e-mærke (else the cheapest), with its price, else the product's PriceRunner page, else
 * PriceRunner's search for the wish (see findWishShop). A wish that already has a link gets
 * another one. `token` lets the app stop it (cancelAiWork):
 * then the link is left as it was.
 */
export async function findWishLink(listId: string, itemId: string, token?: string): Promise<FindWishLinkResult> {
  try {
    const id = uuid.parse(itemId);
    const workToken = aiToken.parse(token);
    let outcome: "found" | "none" | "stopped" = "found";
    let vague = false;
    const items = await withList(listId, async (list) => {
      if ((await listTypeOf(list)) !== "wishlist") throw new Error("Find side is only for wish lists");
      const [item] = await db
        .select({ text: todoItems.text, link: todoItems.link })
        .from(todoItems)
        .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
      if (!item) throw new Error("Item not found");
      const shop = await findWishShop(item.text, item.link);
      if (!shop) {
        outcome = "none";
        return;
      }
      if (await wasCancelled(workToken)) {
        outcome = "stopped";
        return;
      }
      vague = isPriceRunnerSearch(shop.url);
      await db
        .update(todoItems)
        .set({
          link: shop.url,
          ...trustColumns(shop.trust),
          linkPriceOre: shop.priceOre,
          linkPriceSource: shop.priceSource,
        })
        .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
    });
    return outcome === "found" ? { ok: true, items, vague } : { ok: false, reason: outcome };
  } catch (error) {
    console.error("Find side failed:", error);
    return { ok: false, reason: "error" };
  }
}

function isPriceRunnerSearch(url: string) {
  const { hostname, pathname } = new URL(url);
  return /(^|\.)pricerunner\.dk$/.test(hostname) && pathname === "/results";
}

async function listTypeOf(listId: string) {
  const [row] = await db.select({ type: todoLists.type }).from(todoLists).where(eq(todoLists.id, listId));
  return row?.type;
}

export async function setItemDone(
  listId: string,
  itemId: string,
  isDone: boolean,
): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const done = z.boolean().parse(isDone);

  return withList(listId, async (list) => {
    const [item] = await db
      .select({ text: todoItems.text, emoji: todoItems.emoji, isDone: todoItems.isDone })
      .from(todoItems)
      .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
    if (item && done && !item.isDone) await rememberItem(list, item.text, item.emoji);

    await db
      .update(todoItems)
      .set(
        done
          ? { isDone: true, completedAt: new Date() }
          : // Reopened items go to the bottom of the open items.
            { isDone: false, completedAt: null, sortOrder: await nextSortOrder(list) },
      )
      .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
    await tickPlanCopies([id], done);
  });
}

/** Tasks of a plan that were put on the shopping list are ticked with the item there. */
async function tickPlanCopies(shoppingItemIds: string[], done: boolean): Promise<void> {
  await db
    .update(todoItems)
    .set({ isDone: done, completedAt: done ? new Date() : null })
    .where(inArray(todoItems.shoppingItemId, shoppingItemIds));
}

export async function updateItemText(
  listId: string,
  itemId: string,
  text: string,
): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const value = itemText.parse(text);

  return withList(listId, async (list) => {
    const emoji = (await knownEmojis(list, [value])).get(itemKey(value)) ?? null;
    await db
      .update(todoItems)
      .set({ text: value, emoji })
      .where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
  });
}

export async function deleteItem(listId: string, itemId: string): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);

  return withList(listId, async (list) => {
    await db.delete(todoItems).where(and(eq(todoItems.id, id), eq(todoItems.listId, list)));
  });
}

/** Records a ticked-off item so it can be suggested later; a grocery without its amount. */
async function rememberItem(listId: string, written: string, emoji: string | null): Promise<void> {
  const text = (await isGroceryList(listId)) ? splitAmount(written).name : written;
  const key = categoryKey(text);
  if (!key) return;
  await db
    .insert(listItemHistory)
    .values({ listId, key, text: text.trim(), emoji })
    .onConflictDoUpdate({
      target: [listItemHistory.listId, listItemHistory.key],
      set: {
        text: sql`excluded.text`,
        emoji: sql`coalesce(excluded.emoji, ${listItemHistory.emoji})`,
        timesCompleted: sql`${listItemHistory.timesCompleted} + 1`,
        lastCompletedAt: sql`now()`,
      },
    });
  // Counted once per day, for "Mangler vi?".
  await db
    .insert(listItemTicks)
    .values({ listId, key, day: sql`(now() at time zone 'Europe/Copenhagen')::date` })
    .onConflictDoNothing();
}

/** Gives the items sort orders 0, 1, 2, … in the order of the array. */
async function writeOrder(listId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  // One statement, since the Neon HTTP driver has no interactive transactions.
  const cases = sql.join(
    ids.map((id, index) => sql`when ${todoItems.id} = ${id} then ${index}::integer`),
    sql` `,
  );
  await db
    .update(todoItems)
    .set({ sortOrder: sql`case ${cases} else ${todoItems.sortOrder} end` })
    .where(and(eq(todoItems.listId, listId), inArray(todoItems.id, ids)));
}

/** "kage" becomes "Kage". Texts starting with a digit or a capital are left alone. */
function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("da-DK") + text.slice(1);
}

/** Sets each item's text and emoji (null clears it), in one statement. */
async function writeTextAndEmojis(
  listId: string,
  items: { id: string; text: string; emoji: string | null }[],
) {
  if (items.length === 0) return;
  const caseOf = (value: (item: (typeof items)[number]) => string | null) =>
    sql.join(
      items.map((item) => sql`when ${todoItems.id} = ${item.id} then ${value(item)}::text`),
      sql` `,
    );
  await db
    .update(todoItems)
    .set({
      text: sql`case ${caseOf((item) => item.text)} else ${todoItems.text} end`,
      emoji: sql`case ${caseOf((item) => item.emoji)} else ${todoItems.emoji} end`,
    })
    .where(and(eq(todoItems.listId, listId), inArray(todoItems.id, items.map((item) => item.id))));
}

/** Saves a new order for the given items (index in the array becomes the sort order). */
export async function reorderItems(listId: string, orderedIds: string[]): Promise<ListItemDto[]> {
  const ids = z.array(uuid).min(1).max(500).parse(orderedIds);
  return withList(listId, (list) => writeOrder(list, ids));
}

/**
 * Ticked items on a shopping or inventory list, moved by hand: saves their new order and gives the
 * moved item as many tick days as fits between its neighbours (the ★ count they are sorted by).
 * Missing days are added before its first tick, at its usual interval (a week if it has one), and
 * extra days are taken from the oldest end, so the recent rhythm for "Mangler vi?" stays the same.
 */
export async function placeDoneItem(
  listId: string,
  orderedIds: string[],
  text: string,
  days: number,
): Promise<ListItemDto[]> {
  const ids = z.array(uuid).min(1).max(500).parse(orderedIds);
  const key = itemKey(itemText.parse(text));
  const wanted = z.number().int().min(1).max(500).parse(days);
  return withList(listId, async (list) => {
    if (!(await isGroceryList(list))) throw new Error("Only shopping and inventory lists count ticks");
    await writeOrder(list, ids);
    if (!key) return;
    // Also days remembered with an amount ("mælk 3l"), from before amounts were left out.
    const rows = (
      await db
        .select({ key: listItemTicks.key, day: listItemTicks.day })
        .from(listItemTicks)
        .where(eq(listItemTicks.listId, list))
        .orderBy(listItemTicks.day)
    ).filter((row) => itemKey(row.key) === key);
    const have = [...new Set(rows.map((row) => row.day))];
    if (have.length > wanted) {
      await db
        .delete(listItemTicks)
        .where(
          and(
            eq(listItemTicks.listId, list),
            inArray(listItemTicks.key, [...new Set(rows.map((row) => row.key))]),
            inArray(listItemTicks.day, have.slice(0, have.length - wanted)),
          ),
        );
    } else if (have.length < wanted) {
      const dayMs = 86_400_000;
      const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
      const first = have.length > 0 ? time(have[0]) : Date.parse(new Date().toISOString().slice(0, 10));
      const step =
        have.length >= 2 ? Math.max(1, Math.round((time(have.at(-1)!) - first) / dayMs / (have.length - 1))) : 7;
      const added = Array.from({ length: wanted - have.length }, (_, index) =>
        new Date(first - (index + 1) * step * dayMs).toISOString().slice(0, 10),
      );
      await db
        .insert(listItemTicks)
        .values(added.map((day) => ({ listId: list, key, day })))
        .onConflictDoNothing();
    }
  });
}

export type AutoSortResult = { ok: true; items: ListItemDto[] } | { ok: false };

/**
 * Orders the open items of a shopping list by store section (produce first, household last).
 * Items in the same section keep their current order. Sections come from Claude, cached per text.
 */
/** `token`: lets the app stop the work (cancelAiWork); then the order is left as it was. */
export async function autoSortItems(listId: string, token?: string): Promise<AutoSortResult> {
  try {
    const workToken = aiToken.parse(token);
    const items = await withList(listId, async (list) => {
      if (!(await isGroceryList(list))) throw new Error("Auto-sort is only for shopping and inventory lists");

      const open = (await queryListItems(list)).filter((item) => !item.isDone);
      const info = await getItemInfo(open.map((item) => item.text));
      const ordered = open
        .map((item, position) => {
          const known = info.get(itemKey(item.text));
          return {
            id: item.id,
            text: capitalize(item.text),
            emoji: known?.emoji || null,
            rank: sectionRank(known?.section),
            position,
          };
        })
        .sort((a, b) => a.rank - b.rank || a.position - b.position);

      if (await wasCancelled(workToken)) return;
      await writeOrder(list, ordered.map((item) => item.id));
      await writeTextAndEmojis(list, ordered);
    });
    return { ok: true, items };
  } catch (error) {
    console.error("Auto-sort failed:", error);
    return { ok: false };
  }
}

export type ListOffersResult = { ok: true; offers: Record<string, MatchedOffer[]> } | { ok: false };

/** Current offers for the open items of a shopping list, keyed by itemKey(text). */
export async function getListOffers(listId: string): Promise<ListOffersResult> {
  try {
    await requireUser();
    const id = uuid.parse(listId);
    if (!(await isShoppingList(id))) return { ok: true, offers: {} };
    const open = (await queryListItems(id)).filter((item) => !item.isDone);
    const matches = await getOfferMatches(open.map((item) => item.text));
    return { ok: true, offers: Object.fromEntries(matches) };
  } catch (error) {
    console.error("Offer matching failed:", error);
    return { ok: false };
  }
}

export async function clearDoneItems(listId: string): Promise<ListItemDto[]> {
  return withList(listId, async (list) => {
    await db
      .delete(todoItems)
      .where(and(eq(todoItems.listId, list), eq(todoItems.isDone, true)));
  });
}

/** Form action: creates a list and opens it. */
export async function createList(formData: FormData): Promise<void> {
  await requireUser();
  const name = listName.parse(formData.get("name"));
  const type = listType.parse(formData.get("type"));

  const [row] = await db.select({ value: max(todoLists.sortOrder) }).from(todoLists);
  const [list] = await db
    .insert(todoLists)
    .values({ name, type, icon: LIST_TYPE_ICON[type], sortOrder: (row?.value ?? -1) + 1 })
    .returning({ id: todoLists.id });

  changed("lists");
  redirect(`/lists/${list.id}`);
}

export async function renameList(listId: string, name: string): Promise<void> {
  await requireUser();
  const id = uuid.parse(listId);
  await db.update(todoLists).set({ name: listName.parse(name) }).where(eq(todoLists.id, id));
  // The menu shows the list's name.
  changed("lists");
  refresh();
}

/** Shows or hides the list in the menu, and sets its icon there. */
export async function setListMenu(listId: string, settings: { showInMenu: boolean; icon: string }): Promise<void> {
  await requireUser();
  const id = uuid.parse(listId);
  const { showInMenu, icon } = z
    .object({ showInMenu: z.boolean(), icon: z.enum(LIST_ICONS as [string, ...string[]]) })
    .parse(settings);
  await db.update(todoLists).set({ showInMenu, icon }).where(eq(todoLists.id, id));
  changed("lists");
  refresh();
}

/**
 * Shares the list with a link (/del/<token>), or stops sharing it. Returns the new token, or
 * null. The token is random (not the list id), and sharing again makes a new one, so an old
 * link stays dead.
 */
export async function setListShared(listId: string, shared: boolean): Promise<string | null> {
  await requireUser();
  const id = uuid.parse(listId);
  const token = z.boolean().parse(shared) ? randomBytes(18).toString("base64url") : null;
  await db.update(todoLists).set({ shareToken: token }).where(eq(todoLists.id, id));
  changed("lists");
  // The list's "Del" button shows only while it is shared.
  refresh();
  return token;
}

/** Deletes a list and all its items, then goes back to all lists. */
export async function deleteList(listId: string): Promise<void> {
  await requireUser();
  const id = uuid.parse(listId);
  await db.delete(todoLists).where(eq(todoLists.id, id));
  changed("lists");
  redirect("/lists");
}

/**
 * "Ret med tale": what a spoken (or typed) message would change on the list, worked out by
 * Claude. Nothing is changed yet; applyListVoiceChange does that after "Gem".
 */
export async function planListVoiceChange(
  listId: string,
  message: string,
): Promise<{ summary: string; change: ListVoiceChange } | { error: true }> {
  try {
    await requireUser();
    const id = uuid.parse(listId);
    const text = z.string().trim().min(2).max(1000).parse(message);
    const [type, items] = await Promise.all([listTypeOf(id), queryListItems(id)]);
    // Plans have no "Ret med tale".
    if (!type || type === "plan") return { error: true };
    const planned = await planListChange(type, items, text);
    return planned ?? { error: true };
  } catch (error) {
    console.error("Planning the list change failed:", error);
    return { error: true };
  }
}

const VoiceChangeSchema = z.object({
  /** With the ids the page gave them, so what it shows ahead stays the same item. */
  add: z.array(z.object({ id: uuid, text: itemText })).max(50),
  remove: z.array(uuid).max(200),
  done: z.array(uuid).max(200),
  undone: z.array(uuid).max(200),
  rename: z.array(z.object({ id: uuid, text: itemText })).max(200),
});

/** Makes the change "Ret med tale" planned: adds, removes, ticks off, puts back and renames. */
export async function applyListVoiceChange(
  listId: string,
  input: Omit<ListVoiceChange, "add"> & { add: { id: string; text: string }[] },
): Promise<ListItemDto[]> {
  const change = VoiceChangeSchema.parse(input);
  return withList(listId, async (list, userId) => {
    if (change.remove.length > 0) {
      await db.delete(todoItems).where(and(eq(todoItems.listId, list), inArray(todoItems.id, change.remove)));
    }
    for (const entry of change.rename) {
      const emoji = (await knownEmojis(list, [entry.text])).get(itemKey(entry.text)) ?? null;
      await db
        .update(todoItems)
        .set({ text: entry.text, emoji })
        .where(and(eq(todoItems.id, entry.id), eq(todoItems.listId, list)));
    }
    if (change.done.length > 0) {
      const ticked = await db
        .select({ text: todoItems.text, emoji: todoItems.emoji })
        .from(todoItems)
        .where(and(eq(todoItems.listId, list), eq(todoItems.isDone, false), inArray(todoItems.id, change.done)));
      for (const item of ticked) await rememberItem(list, item.text, item.emoji);
      await db
        .update(todoItems)
        .set({ isDone: true, completedAt: new Date() })
        .where(and(eq(todoItems.listId, list), inArray(todoItems.id, change.done)));
      await tickPlanCopies(change.done, true);
    }
    for (const itemId of change.undone) {
      await db
        .update(todoItems)
        .set({ isDone: false, completedAt: null, sortOrder: await nextSortOrder(list) })
        .where(and(eq(todoItems.id, itemId), eq(todoItems.listId, list)));
      await tickPlanCopies([itemId], false);
    }
    if (change.add.length > 0) {
      await insertItems(list, change.add, userId);
    }
  });
}
