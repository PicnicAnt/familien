"use server";

import { and, eq, isNotNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { nextSortOrder } from "@/lib/list-mutations";
import { MAX_ITEM_LENGTH, MAX_NOTE_LENGTH, MAX_RESERVER_NAME_LENGTH, type ListItemDto } from "@/lib/list-types";
import { queryListItems } from "@/lib/lists";
import { cleanName, MAX_RESPONSIBLE } from "@/lib/plans";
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
  /** The point in the programme a task belongs to. */
  parentId: uuid.nullable(),
  responsible: z
    .array(z.string().transform(cleanName).pipe(z.string().min(1).max(MAX_RESERVER_NAME_LENGTH)))
    .max(MAX_RESPONSIBLE)
    .transform((names) => [...new Set(names)]),
});

export type PlanPoint = z.input<typeof point>;

/** A task can only be under a point in the same plan's programme, which is never under another itself. */
async function validParent(listId: string, { time, parentId }: { time: string | null; parentId: string | null }): Promise<string | null> {
  if (time || !parentId) return null;
  const [parent] = await db
    .select({ id: todoItems.id })
    .from(todoItems)
    .where(and(eq(todoItems.id, parentId), eq(todoItems.listId, listId), isNotNull(todoItems.time)));
  return parent?.id ?? null;
}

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
    const parents = await Promise.all(points.map((item) => validParent(list, item)));
    await db
      .insert(todoItems)
      .values(points.map((item, index) => ({ ...item, parentId: parents[index], listId: list, createdBy: userId, sortOrder: first + index })))
      .onConflictDoNothing({ target: todoItems.id });
  });
}

export async function updatePlanItem(listId: string, itemId: string, input: PlanPoint): Promise<ListItemDto[]> {
  const id = uuid.parse(itemId);
  const { text, time, note, parentId, responsible } = point.parse(input);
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
        parentId: await validParent(list, { time, parentId }),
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

