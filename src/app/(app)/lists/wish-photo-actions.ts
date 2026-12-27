"use server";

import { and, eq, inArray } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { aiToken, wasCancelled } from "@/lib/ai-work";
import { MAX_PHOTO_BASE64, type ListItemDto, newId } from "@/lib/list-types";
import { insertItems, nextSortOrder } from "@/lib/list-mutations";
import { queryListItems } from "@/lib/lists";
import { todayIso } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { readPlanPhoto } from "@/lib/plan-photo-reader";
import { requireUser } from "@/lib/session";
import { getItemInfo } from "@/lib/categorize";
import { categoryKey } from "@/lib/grocery-sections";
import { readInventoryPhoto } from "@/lib/inventory-photo-reader";
import { readWishPhoto } from "@/lib/wish-photo-reader";

const { todoItems, todoLists } = schema;

/** Gives the list's items without an emoji one, where a fitting one exists. */
async function addEmojis(listId: string): Promise<void> {
  const missing = (await queryListItems(listId)).filter((item) => !item.emoji);
  if (missing.length === 0) return;
  const info = await getItemInfo(missing.map((item) => item.text));
  for (const item of missing) {
    const emoji = info.get(categoryKey(item.text))?.emoji;
    if (emoji) await db.update(todoItems).set({ emoji }).where(eq(todoItems.id, item.id));
  }
}

/** A JPEG (base64, no data: prefix), as the app sends it after scaling the photo down. */
const jpegBase64 = z
  .string()
  .max(MAX_PHOTO_BASE64)
  .regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/);

export type WishPhotoResult =
  | { ok: true; added: number; items: ListItemDto[] }
  | { ok: false; reason: "none" | "error" | "stopped" };

/**
 * "Scan": Claude reads the wishes on a photo of a wish list, or the groceries on a photo of the
 * fridge or a cupboard for an inventory list, and they are added to it.
 * Wishes already on the list are skipped. `token` lets the app stop it (see cancelAiWork):
 * then nothing is added.
 */
export async function addWishesFromPhoto(
  listId: string,
  photo: string,
  token?: string,
): Promise<WishPhotoResult> {
  const user = await requireUser();
  const id = z.uuid().parse(listId);
  const image = jpegBase64.parse(photo);
  const workToken = aiToken.parse(token);

  const [list] = await db
    .select({ type: todoLists.type })
    .from(todoLists)
    .where(and(eq(todoLists.id, id), inArray(todoLists.type, ["wishlist", "inventory"])));
  if (!list) throw new Error("Not a wish or inventory list");

  try {
    const wishes =
      list.type === "inventory"
        ? (await readInventoryPhoto(image)).map((text) => ({ text, link: null }))
        : await readWishPhoto(image);
    if (await wasCancelled(workToken)) return { ok: false, reason: "stopped" };
    if (wishes.length === 0) return { ok: false, reason: "none" };

    const openBefore = new Set(
      (await queryListItems(id))
        .filter((item) => !item.isDone)
        .map((item) => item.id),
    );
    const ids = await insertItems(
      id,
      wishes.map((wish) => ({ id: newId(), text: wish.text, link: wish.link })),
      user.id,
    );
    // Groceries get their emojis at once (known ones from the database, new ones from Claude),
    // as "Efter butik" gives them.
    if (list.type === "inventory") await addEmojis(id).catch((error) => console.error("Emojis failed:", error));
    changed("lists");
    return {
      ok: true,
      added: new Set(ids.filter((itemId) => !openBefore.has(itemId))).size,
      items: await queryListItems(id),
    };
  } catch (error) {
    console.error("Reading a wish photo failed:", error);
    return { ok: false, reason: "error" };
  }
}

/**
 * "Scan" on a plan: Claude reads a plan written on paper, and its points are added with their time
 * and who does them. Points already there are skipped, so the same paper can be scanned again.
 * The day is taken from the paper only when the plan has none.
 */
export async function addPlanFromPhoto(listId: string, photo: string, token?: string): Promise<WishPhotoResult> {
  const user = await requireUser();
  const id = z.uuid().parse(listId);
  const image = jpegBase64.parse(photo);
  const workToken = aiToken.parse(token);

  const [list] = await db.select({ type: todoLists.type, eventDate: todoLists.eventDate }).from(todoLists).where(eq(todoLists.id, id));
  if (list?.type !== "plan") throw new Error("Not a plan");

  try {
    const [family, before] = await Promise.all([getFamilyMembers(), queryListItems(id)]);
    const names = [...new Set([...family.map((member) => member.name), ...before.flatMap((item) => item.responsible)])];
    const plan = await readPlanPhoto(image, { names, today: todayIso() });
    if (await wasCancelled(workToken)) return { ok: false, reason: "stopped" };
    if (plan.points.length === 0) return { ok: false, reason: "none" };

    const keyOf = (point: { text: string; time: string | null }) => `${point.time ?? ""} ${point.text.toLocaleLowerCase("da-DK")}`;
    // Read again: someone may have added points while Claude was reading.
    const known = new Set((await queryListItems(id)).map(keyOf));
    const added = plan.points.filter((point) => {
      const key = keyOf(point);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    if (added.length > 0) {
      const first = await nextSortOrder(id);
      await db.insert(todoItems).values(
        added.map(({ done, ...point }, index) => ({
          ...point,
          listId: id,
          createdBy: user.id,
          sortOrder: first + index,
          isDone: done,
          completedAt: done ? new Date() : null,
        })),
      );
    }
    if (plan.date && !list.eventDate) await db.update(todoLists).set({ eventDate: plan.date }).where(eq(todoLists.id, id));
    changed("lists");
    // The day at the top of the page comes with the page itself.
    refresh();
    return { ok: true, added: added.length, items: await queryListItems(id) };
  } catch (error) {
    console.error("Reading a plan photo failed:", error);
    return { ok: false, reason: "error" };
  }
}
