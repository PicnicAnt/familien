import "server-only";
import { asc, eq, max } from "drizzle-orm";
import { getCachedInfo } from "@/lib/categorize";
import { db, schema } from "@/lib/db";
import { categoryKey } from "@/lib/grocery-sections";

const { todoItems, todoLists } = schema;

export async function nextSortOrder(listId: string): Promise<number> {
  const [row] = await db
    .select({ value: max(todoItems.sortOrder) })
    .from(todoItems)
    .where(eq(todoItems.listId, listId));
  return (row?.value ?? -1) + 1;
}

const normalize = (text: string) => text.trim().toLocaleLowerCase("da-DK");

export async function isShoppingList(listId: string): Promise<boolean> {
  const [row] = await db
    .select({ type: todoLists.type })
    .from(todoLists)
    .where(eq(todoLists.id, listId));
  return row?.type === "shopping";
}

/** Lists of groceries (shopping and inventory): sorted by store section, with emojis. */
export async function isGroceryList(listId: string): Promise<boolean> {
  const [row] = await db
    .select({ type: todoLists.type })
    .from(todoLists)
    .where(eq(todoLists.id, listId));
  return row?.type === "shopping" || row?.type === "inventory";
}

/** Emojis already known for these texts (from earlier auto-sorts). Never calls Claude. */
export async function knownEmojis(listId: string, texts: string[]): Promise<Map<string, string>> {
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
 * Returns the id each item has on the list, in order: the existing item's id when it was
 * already there. Callers must have checked the user and that the list exists.
 */
export async function insertItems(
  listId: string,
  items: { id: string; text: string; link?: string | null }[],
  userId: string | null,
): Promise<string[]> {
  const ids: string[] = [];
  const existing = await db
    .select({ id: todoItems.id, text: todoItems.text, isDone: todoItems.isDone })
    .from(todoItems)
    .where(eq(todoItems.listId, listId));
  const byText = new Map(existing.map((item) => [normalize(item.text), item]));
  const emojis = await knownEmojis(listId, items.map((item) => item.text));
  let sortOrder = await nextSortOrder(listId);

  for (const item of items) {
    const match = byText.get(normalize(item.text));
    ids.push(match?.id ?? item.id);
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
          listId,
          text: item.text,
          link: item.link ?? null,
          emoji: emojis.get(categoryKey(item.text)) ?? null,
          createdBy: userId,
          sortOrder: sortOrder++,
        })
        .onConflictDoNothing({ target: todoItems.id });
      byText.set(normalize(item.text), { id: item.id, text: item.text, isDone: false });
    }
  }
  return ids;
}

/** The family's main shopping list (the first one), or null if there is none. */
export async function getMainShoppingListId(): Promise<string | null> {
  const [list] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(eq(todoLists.type, "shopping"))
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.createdAt))
    .limit(1);
  return list?.id ?? null;
}
