import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/session";

const { todoItems, todoLists } = schema;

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

/** One list with its items, or null if the id is unknown or malformed. */
export async function getListWithItems(id: string) {
  await requireUser();
  if (!z.uuid().safeParse(id).success) return null;

  const [list] = await db.select().from(todoLists).where(eq(todoLists.id, id)).limit(1);
  if (!list) return null;

  const items = await db
    .select()
    .from(todoItems)
    .where(eq(todoItems.listId, id))
    .orderBy(asc(todoItems.isDone), asc(todoItems.sortOrder), asc(todoItems.createdAt));

  return { ...list, items };
}

/** Lists of a given type with open counts, for the overview page. */
export async function getListsOfType(type: "shopping" | "todo") {
  const lists = await getListsWithOpenCounts();
  return lists.filter((list) => list.type === type);
}
