"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { getMainShoppingListId, insertItems, nextSortOrder } from "@/lib/list-mutations";
import { MAX_ITEM_LENGTH, MAX_NOTE_LENGTH, MAX_RESERVER_NAME_LENGTH, newId, type ListItemDto } from "@/lib/list-types";
import { queryListItems } from "@/lib/lists";
import { cleanName, MAX_RESPONSIBLE, shoppingText } from "@/lib/plans";
import { requireUser } from "@/lib/session";

const { todoItems, todoLists } = schema;

/* What only plans (lists of the type "plan") can do; ticking, deleting and sharing are the lists' own actions. */

const uuid = z.uuid();
const point = z.object({
  text: z.string().trim().min(1).max(MAX_ITEM_LENGTH),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  note: z
    .string()
    .trim()
    .max(MAX_NOTE_LENGTH)
    .nullable()
    .transform((value) => value || null),
  responsible: z
    .array(z.string().transform(cleanName).pipe(z.string().min(1).max(MAX_RESERVER_NAME_LENGTH)))
    .max(MAX_RESPONSIBLE)
    .transform((names) => [...new Set(names)]),
});

export type PlanPoint = z.input<typeof point>;

async function withPlan(
  listId: string,
  mutate: (listId: string, userId: string) => Promise<void>,
): Promise<ListItemDto[]> {
  const user = await requireUser();
  const id = uuid.parse(listId);
  const [list] = await db.select({ type: todoLists.type }).from(todoLists).where(eq(todoLists.id, id));
  if (list?.type !== "plan") throw new Error("Plan not found");
  await mutate(id, user.id);
  changed("lists");
  return queryListItems(id);
}

/** Adds points. Unlike on other lists the same text may be there twice ("Skål" at 18 and at 24). */
export async function addPlanItems(listId: string, items: (PlanPoint & { id: string })[]): Promise<ListItemDto[]> {
  const points = z.array(point.extend({ id: uuid })).min(1).max(100).parse(items);
  return withPlan(listId, async (list, userId) => {
    const first = await nextSortOrder(list);
    await db
      .insert(todoItems)
      .values(points.map((item, index) => ({ ...item, listId: list, createdBy: userId, sortOrder: first + index })))
      .onConflictDoNothing({ target: todoItems.id });
  });
}

export async function updatePlanItem(listId: string, itemId: string, input: PlanPoint): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const { text, time, note, responsible } = point.parse(input);
  return withPlan(listId, async (list) => {
    const where = and(eq(todoItems.id, id), eq(todoItems.listId, list));
    const [before] = await db.select({ responsible: todoItems.responsible }).from(todoItems).where(where);
    if (!before) return;
    // A friend who took the task on the shared page can undo that until the family gives it to someone else.
    const samePeople = before.responsible.join("\n") === responsible.join("\n");
    await db
      .update(todoItems)
      .set({
        text,
        time,
        note,
        responsible,
        ...(samePeople ? {} : { reservedGuest: null }),
        // The programme isn't ticked off.
        ...(time ? { isDone: false, completedAt: null } : {}),
      })
      .where(where);
  });
}

export async function setPlanDate(listId: string, date: string | null): Promise<void> {
  const eventDate = z.iso.date().nullable().parse(date);
  await withPlan(listId, async (list) => {
    await db.update(todoLists).set({ eventDate }).where(eq(todoLists.id, list));
  });
  refresh();
}

/**
 * Puts a task on the family's shopping list too ("Køb bordbomber" as "Bordbomber"). The two are
 * joined: ticking it in the shop ticks it here (tickPlanCopies). Null when there is no shopping list.
 */
export async function putOnShoppingList(listId: string, itemId: string): Promise<ListItemDto[] | null> {
  const user = await requireUser();
  const id = uuid.parse(itemId);
  const shopping = await getMainShoppingListId();
  if (!shopping) return null;
  return withPlan(listId, async (list) => {
    const where = and(eq(todoItems.id, id), eq(todoItems.listId, list));
    const [item] = await db.select({ text: todoItems.text }).from(todoItems).where(where);
    if (!item) return;
    const [shoppingItemId] = await insertItems(shopping, [{ id: newId(), text: shoppingText(item.text) }], user.id);
    await db.update(todoItems).set({ shoppingItemId }).where(where);
  });
}
