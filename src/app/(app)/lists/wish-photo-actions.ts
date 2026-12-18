"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { changed } from "@/lib/cache-tags";
import { db, schema } from "@/lib/db";
import { aiToken, wasCancelled } from "@/lib/ai-work";
import { MAX_PHOTO_BASE64, type ListItemDto, newId } from "@/lib/list-types";
import { insertItems } from "@/lib/list-mutations";
import { queryListItems } from "@/lib/lists";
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
