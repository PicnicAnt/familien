import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { isGroceryType, itemKey, splitAmount } from "@/lib/item-amount";
import { addDaysIso } from "@/lib/dates";
import type { ListItemDto, SuggestionDto } from "@/lib/list-types";
import { restockSuggestions, type RestockSuggestion } from "@/lib/restock";
import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";

const { listItemHistory, listItemTicks, todoItems, todoLists } = schema;

/** Today in Copenhagen, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());

/** Rows about the same item, whatever its amount, as one: its name without the amount. */
function mergeByItem<T extends { key: string; text: string }>(rows: T[], merge: (a: T, b: T) => T): T[] {
  const merged = new Map<string, T>();
  for (const row of rows) {
    const key = itemKey(row.text);
    const one = { ...row, key, text: splitAmount(row.text).name };
    const known = merged.get(key);
    merged.set(key, known ? merge(known, one) : one);
  }
  return [...merged.values()];
}

/** "Mangler vi?" for a list: what is usually bought by now and isn't on it. */
async function getRestock(listId: string, items: ListItemDto[]): Promise<RestockSuggestion[]> {
  const stats = await db
    .select({
      key: listItemTicks.key,
      text: listItemHistory.text,
      emoji: listItemHistory.emoji,
      days: sql<number>`count(*)::int`,
      firstDay: sql<string>`min(${listItemTicks.day})::text`,
      lastDay: sql<string>`max(${listItemTicks.day})::text`,
    })
    .from(listItemTicks)
    .innerJoin(
      listItemHistory,
      and(eq(listItemHistory.listId, listItemTicks.listId), eq(listItemHistory.key, listItemTicks.key)),
    )
    // The last half year: habits change.
    .where(and(eq(listItemTicks.listId, listId), sql`${listItemTicks.day} > current_date - 180`))
    .groupBy(listItemTicks.key, listItemHistory.text, listItemHistory.emoji);
  // What was remembered with its amount ("Mælk 3l") counts as the item itself.
  const merged = mergeByItem(stats, (a, b) => ({
    ...a,
    emoji: a.emoji ?? b.emoji,
    days: a.days + b.days,
    firstDay: a.firstDay < b.firstDay ? a.firstDay : b.firstDay,
    lastDay: a.lastDay > b.lastDay ? a.lastDay : b.lastDay,
  }));
  const onList = new Set(items.filter((item) => !item.isDone).map((item) => itemKey(item.text)));
  return restockSuggestions(merged, today(), onList);
}

export const isUuid = (value: string) => z.uuid().safeParse(value).success;

/**
 * What the family has at home: the items not ticked off (used up) on every inventory list, and
 * the first inventory list (for a link to it).
 * Cached: callers check the login first.
 */
export async function getInventory(): Promise<{ listId: string | null; items: string[] }> {
  "use cache";
  cacheTag(TAGS.lists);
  const [first] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(eq(todoLists.type, "inventory"))
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.name))
    .limit(1);
  const rows = await db
    .select({ text: todoItems.text })
    .from(todoItems)
    .innerJoin(todoLists, eq(todoLists.id, todoItems.listId))
    .where(and(eq(todoLists.type, "inventory"), eq(todoItems.isDone, false)));
  return { listId: first?.id ?? null, items: rows.map((row) => row.text) };
}

/** All lists with the number of items not yet done (a plan's programme is not to be done). Cached: callers check the login first. */
export async function getListsWithOpenCounts() {
  "use cache";
  cacheTag(TAGS.lists);
  return db
    .select({
      id: todoLists.id,
      name: todoLists.name,
      type: todoLists.type,
      icon: todoLists.icon,
      openCount: count(todoItems.id),
    })
    .from(todoLists)
    .leftJoin(todoItems, and(eq(todoItems.listId, todoLists.id), eq(todoItems.isDone, false), isNull(todoItems.time)))
    .groupBy(todoLists.id)
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.name));
}

export type ListLink = { id: string; name: string; icon: string; showInMenu: boolean };

/** All lists for the switcher on a list page and the menu, in the lists' order. */
export async function getListLinks(): Promise<ListLink[]> {
  "use cache";
  cacheTag(TAGS.lists);
  return db
    .select({ id: todoLists.id, name: todoLists.name, icon: todoLists.icon, showInMenu: todoLists.showInMenu })
    .from(todoLists)
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.name));
}

/** The list the app shortcut opens: the first one in the menu, else the first shopping list, else any. */
export async function getDefaultList(): Promise<{ id: string } | null> {
  "use cache";
  cacheTag(TAGS.lists);
  const [row] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .orderBy(
      desc(todoLists.showInMenu),
      sql`${todoLists.type} = 'shopping' desc`,
      asc(todoLists.sortOrder),
      asc(todoLists.name),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Items of a list: open items in their manual order, then done items, most recently done first.
 * Callers must have checked that a user is logged in.
 */
const reservedAtFormat = new Intl.DateTimeFormat("da-DK", {
  timeZone: "Europe/Copenhagen",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export async function queryListItems(listId: string): Promise<ListItemDto[]> {
  const rows = await db
    .select({
      id: todoItems.id,
      text: todoItems.text,
      emoji: todoItems.emoji,
      isDone: todoItems.isDone,
      sortOrder: todoItems.sortOrder,
      link: todoItems.link,
      linkCertified: todoItems.linkCertified,
      linkRating: todoItems.linkRating,
      linkReviews: todoItems.linkReviews,
      linkPriceOre: todoItems.linkPriceOre,
      linkPriceSource: todoItems.linkPriceSource,
      reservedBy: todoItems.reservedBy,
      reservedAt: todoItems.reservedAt,
      time: todoItems.time,
      note: todoItems.note,
      parentId: todoItems.parentId,
      responsible: todoItems.responsible,
      shoppingItemId: todoItems.shoppingItemId,
    })
    .from(todoItems)
    .where(eq(todoItems.listId, listId))
    .orderBy(
      asc(todoItems.isDone),
      asc(todoItems.sortOrder),
      desc(todoItems.completedAt),
      asc(todoItems.createdAt),
    );
  return rows.map(({ reservedBy, reservedAt, shoppingItemId, ...item }) => ({
    ...item,
    onShoppingList: shoppingItemId !== null,
    reservation: reservedAt ? { name: reservedBy ?? "", when: reservedAtFormat.format(reservedAt) } : null,
  }));
}

export async function listExists(listId: string): Promise<boolean> {
  if (!isUuid(listId)) return false;
  const rows = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(eq(todoLists.id, listId))
    .limit(1);
  return rows.length > 0;
}

/** One list with its items, or null if the id is unknown or malformed. */
export async function getListWithItems(id: string) {
  "use cache";
  cacheTag(TAGS.lists);
  // "Mangler vi?" depends on today's date.
  cacheLife("hours");
  if (!isUuid(id)) return null;

  const [list] = await db.select().from(todoLists).where(eq(todoLists.id, id)).limit(1);
  if (!list) return null;

  const [items, suggestions] = await Promise.all([queryListItems(id), getSuggestions(id, isGroceryType(list.type))]);
  const restock = list.type === "shopping" ? await getRestock(id, items) : [];
  return {
    id: list.id,
    name: list.name,
    type: list.type,
    icon: list.icon,
    showInMenu: list.showInMenu,
    shareToken: list.shareToken,
    eventDate: list.eventDate,
    items,
    suggestions,
    restock,
  };
}

/** Items ticked off on this list before, most used first; groceries without their amounts. */
async function getSuggestions(listId: string, isGrocery: boolean, limit = 500): Promise<SuggestionDto[]> {
  const ticks = db
    .select({
      key: listItemTicks.key,
      days: sql<number>`count(*)`.as("days"),
      lastDay: sql<string>`max(${listItemTicks.day})`.as("last_day"),
    })
    .from(listItemTicks)
    .where(eq(listItemTicks.listId, listId))
    .groupBy(listItemTicks.key)
    .as("ticks");
  const rows = await db
    .select({
      key: listItemHistory.key,
      text: listItemHistory.text,
      emoji: listItemHistory.emoji,
      timesCompleted: listItemHistory.timesCompleted,
      daysTicked: sql<number>`coalesce(${ticks.days}, 0)::int`,
      tickedToday: sql<boolean>`coalesce(${ticks.lastDay} = (now() at time zone 'Europe/Copenhagen')::date, false)`,
    })
    .from(listItemHistory)
    .leftJoin(ticks, eq(ticks.key, listItemHistory.key))
    .where(eq(listItemHistory.listId, listId))
    .orderBy(desc(listItemHistory.timesCompleted), desc(listItemHistory.lastCompletedAt))
    .limit(limit);
  if (!isGrocery) return rows;
  return mergeByItem(rows, (a, b) => ({
    ...a,
    emoji: a.emoji ?? b.emoji,
    timesCompleted: a.timesCompleted + b.timesCompleted,
    daysTicked: a.daysTicked + b.daysTicked,
    tickedToday: a.tickedToday || b.tickedToday,
  })).sort((a, b) => b.timesCompleted - a.timesCompleted);
}

/** Shopping lists with their first few open items, for the overview page. */
export async function getShoppingOverview(previewCount = 5) {
  "use cache";
  cacheTag(TAGS.lists);
  const lists = (await getListsWithOpenCounts()).filter((list) => list.type === "shopping");
  return Promise.all(
    lists.map(async (list) => {
      const preview = await db
        .select({ id: todoItems.id, text: todoItems.text, emoji: todoItems.emoji })
        .from(todoItems)
        .where(and(eq(todoItems.listId, list.id), eq(todoItems.isDone, false)))
        .orderBy(asc(todoItems.sortOrder), asc(todoItems.createdAt))
        .limit(previewCount);
      return { ...list, preview };
    }),
  );
}

/** How long before its day a plan shows on the overview. */
const PLAN_DAYS_AHEAD = 14;

/** Plans with a date, with their first open tasks. Cached: callers check the login first. */
async function getDatedPlans(previewCount: number) {
  "use cache";
  cacheTag(TAGS.lists);
  const [lists, dates] = await Promise.all([
    getListsWithOpenCounts(),
    db
      .select({ id: todoLists.id, eventDate: todoLists.eventDate })
      .from(todoLists)
      .where(and(eq(todoLists.type, "plan"), isNotNull(todoLists.eventDate)))
      .orderBy(asc(todoLists.eventDate)),
  ]);
  return Promise.all(
    dates.flatMap(({ id, eventDate }) => {
      const list = lists.find((entry) => entry.id === id);
      if (!list || !eventDate) return [];
      return db
        .select({ id: todoItems.id, text: todoItems.text, responsible: todoItems.responsible })
        .from(todoItems)
        .where(and(eq(todoItems.listId, id), eq(todoItems.isDone, false), isNull(todoItems.time)))
        .orderBy(asc(todoItems.sortOrder), asc(todoItems.createdAt))
        .limit(previewCount)
        .then((preview) => ({ ...list, eventDate, preview }));
    }),
  );
}

/** The plans coming up (or today), soonest first, for the overview. */
export async function getUpcomingPlans(todayDate: string, previewCount: number) {
  const last = addDaysIso(todayDate, PLAN_DAYS_AHEAD);
  return (await getDatedPlans(previewCount)).filter((plan) => plan.eventDate >= todayDate && plan.eventDate <= last);
}

/** An item the family has ticked off on its shopping lists, and how often (see listItemHistory). */
export type BoughtItem = { key: string; times: number };

/**
 * What the family buys, most bought first: used to sort Tilbud by "Ofte købt".
 * Callers check the login.
 */
export async function getBoughtItems(): Promise<BoughtItem[]> {
  "use cache";
  cacheTag(TAGS.lists);
  const times = sql<number>`sum(${listItemHistory.timesCompleted})::int`;
  return db
    .select({ key: listItemHistory.key, times })
    .from(listItemHistory)
    .innerJoin(todoLists, eq(todoLists.id, listItemHistory.listId))
    .where(eq(todoLists.type, "shopping"))
    .groupBy(listItemHistory.key)
    .orderBy(desc(times))
    .limit(300);
}
