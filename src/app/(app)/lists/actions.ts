"use server";

import { and, eq, inArray, max, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCachedInfo, getItemInfo } from "@/lib/categorize";
import { db, schema } from "@/lib/db";
import { categoryKey, sectionRank } from "@/lib/grocery-sections";
import {
  MAX_ITEM_LENGTH,
  MAX_LIST_NAME_LENGTH,
  type ListItemDto,
} from "@/lib/list-types";
import { listExists, queryListItems } from "@/lib/lists";
import { getOfferMatches } from "@/lib/offer-matching";
import type { OfferDto } from "@/lib/stores";
import { requireUser } from "@/lib/session";

const { listItemHistory, todoItems, todoLists } = schema;

const uuid = z.uuid();
const itemText = z.string().trim().min(1).max(MAX_ITEM_LENGTH);
const listName = z.string().trim().min(1).max(MAX_LIST_NAME_LENGTH);
const listType = z.enum(["shopping", "todo"]);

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
  return queryListItems(id);
}

async function nextSortOrder(listId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(todoItems.sortOrder) })
    .from(todoItems)
    .where(eq(todoItems.listId, listId));
  return (row?.value ?? -1) + 1;
}

const normalize = (text: string) => text.toLocaleLowerCase("da-DK");

async function isShoppingList(listId: string): Promise<boolean> {
  const [row] = await db
    .select({ type: todoLists.type })
    .from(todoLists)
    .where(eq(todoLists.id, listId));
  return row?.type === "shopping";
}

/** Emojis already known for these texts (from earlier auto-sorts). Never calls Claude. */
async function knownEmojis(listId: string, texts: string[]): Promise<Map<string, string>> {
  const emojis = new Map<string, string>();
  if (!(await isShoppingList(listId))) return emojis;
  for (const [key, info] of await getCachedInfo(texts)) {
    if (info.emoji) emojis.set(key, info.emoji);
  }
  return emojis;
}

/**
 * Adds items to a list. An item that is already on the list is skipped;
 * one that was ticked off earlier is put back on the list instead of duplicated.
 */
export async function addItems(
  listId: string,
  items: { id: string; text: string }[],
): Promise<ListItemDto[]> {
  const parsed = z.array(z.object({ id: uuid, text: itemText })).min(1).max(100).parse(items);

  return withList(listId, async (id, userId) => {
    const existing = await db
      .select({ id: todoItems.id, text: todoItems.text, isDone: todoItems.isDone })
      .from(todoItems)
      .where(eq(todoItems.listId, id));
    const byText = new Map(existing.map((item) => [normalize(item.text), item]));
    const emojis = await knownEmojis(id, parsed.map((item) => item.text));
    let sortOrder = await nextSortOrder(id);

    for (const item of parsed) {
      const match = byText.get(normalize(item.text));
      if (match && !match.isDone) continue;

      if (match) {
        await db
          .update(todoItems)
          .set({ isDone: false, completedAt: null, sortOrder: sortOrder++ })
          .where(eq(todoItems.id, match.id));
        match.isDone = false;
      } else {
        await db
          .insert(todoItems)
          .values({
            id: item.id,
            listId: id,
            text: item.text,
            emoji: emojis.get(categoryKey(item.text)) ?? null,
            createdBy: userId,
            sortOrder: sortOrder++,
          })
          .onConflictDoNothing({ target: todoItems.id });
        byText.set(normalize(item.text), { id: item.id, text: item.text, isDone: false });
      }
    }
  });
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
  });
}

export async function updateItemText(
  listId: string,
  itemId: string,
  text: string,
): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const value = itemText.parse(text);

  return withList(listId, async (list) => {
    const emoji = (await knownEmojis(list, [value])).get(categoryKey(value)) ?? null;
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

/** Records a ticked-off item so it can be suggested later. */
async function rememberItem(listId: string, text: string, emoji: string | null): Promise<void> {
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

export type AutoSortResult = { ok: true; items: ListItemDto[] } | { ok: false };

/**
 * Orders the open items of a shopping list by store section (produce first, household last).
 * Items in the same section keep their current order. Sections come from Claude, cached per text.
 */
export async function autoSortItems(listId: string): Promise<AutoSortResult> {
  try {
    const items = await withList(listId, async (list) => {
      if (!(await isShoppingList(list))) throw new Error("Auto-sort is only for shopping lists");

      const open = (await queryListItems(list)).filter((item) => !item.isDone);
      const info = await getItemInfo(open.map((item) => item.text));
      const ordered = open
        .map((item, position) => {
          const known = info.get(categoryKey(item.text));
          return {
            id: item.id,
            text: capitalize(item.text),
            emoji: known?.emoji || null,
            rank: sectionRank(known?.section),
            position,
          };
        })
        .sort((a, b) => a.rank - b.rank || a.position - b.position);

      await writeOrder(list, ordered.map((item) => item.id));
      await writeTextAndEmojis(list, ordered);
    });
    return { ok: true, items };
  } catch (error) {
    console.error("Auto-sort failed:", error);
    return { ok: false };
  }
}

export type ListOffersResult = { ok: true; offers: Record<string, OfferDto[]> } | { ok: false };

/** Current offers for the open items of a shopping list, keyed by categoryKey(text). */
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
    .values({ name, type, sortOrder: (row?.value ?? -1) + 1 })
    .returning({ id: todoLists.id });

  redirect(`/lists/${list.id}`);
}

export async function renameList(listId: string, name: string): Promise<void> {
  await requireUser();
  const id = uuid.parse(listId);
  await db.update(todoLists).set({ name: listName.parse(name) }).where(eq(todoLists.id, id));
}

/** Deletes a list and all its items, then goes back to all lists. */
export async function deleteList(listId: string): Promise<void> {
  await requireUser();
  const id = uuid.parse(listId);
  await db.delete(todoLists).where(eq(todoLists.id, id));
  redirect("/lists");
}
