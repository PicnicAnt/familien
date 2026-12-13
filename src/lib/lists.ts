import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import type { ListItemDto } from "@/lib/list-types";
import { requireUser } from "@/lib/session";

const { todoItems, todoLists } = schema;

export const isUuid = (value: string) => z.uuid().safeParse(value).success;

/** All lists with the number of items not yet done. */
export async function getListsWithOpenCounts() {
  await requireUser();
  return db
    .select({
      id: todoLists.id,
      name: todoLists.name,
      type: todoLists.type,
      openCount: count(todoItems.id),
    })
    .from(todoLists)
    .leftJoin(todoItems, and(eq(todoItems.listId, todoLists.id), eq(todoItems.isDone, false)))
    .groupBy(todoLists.id)
    .orderBy(asc(todoLists.sortOrder), asc(todoLists.name));
}

/**
 * Items of a list: open items in their manual order, then done items, most recently done first.
 * Callers must have checked that a user is logged in.
 */
export async function queryListItems(listId: string): Promise<ListItemDto[]> {
  return db
    .select({
      id: todoItems.id,
      text: todoItems.text,
      isDone: todoItems.isDone,
      sortOrder: todoItems.sortOrder,
    })
    .from(todoItems)
    .where(eq(todoItems.listId, listId))
    .orderBy(
      asc(todoItems.isDone),
      asc(todoItems.sortOrder),
      desc(todoItems.completedAt),
      asc(todoItems.createdAt),
    );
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
  await requireUser();
  if (!isUuid(id)) return null;

  const [list] = await db.select().from(todoLists).where(eq(todoLists.id, id)).limit(1);
  if (!list) return null;

  return { id: list.id, name: list.name, type: list.type, items: await queryListItems(id) };
}

/** Shopping lists with their first few open items, for the overview page. */
export async function getShoppingOverview(previewCount = 5) {
  const lists = (await getListsWithOpenCounts()).filter((list) => list.type === "shopping");
  return Promise.all(
    lists.map(async (list) => {
      const preview = await db
        .select({ id: todoItems.id, text: todoItems.text })
        .from(todoItems)
        .where(and(eq(todoItems.listId, list.id), eq(todoItems.isDone, false)))
        .orderBy(asc(todoItems.sortOrder), asc(todoItems.createdAt))
        .limit(previewCount);
      return { ...list, preview };
    }),
  );
}
