"use server";

import { asc, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

const { allowedUsers } = schema;

export type AccessEntry = { id: string; name: string; email: string; isAdmin: boolean; isYou: boolean };


/** Who can log in (the allowlist), admins first, then in the order they were added. */
export async function listAccess(): Promise<AccessEntry[]> {
  const user = await requireAdmin();
  const rows = await db
    .select({ id: allowedUsers.id, name: allowedUsers.displayName, email: allowedUsers.email, isAdmin: allowedUsers.isAdmin })
    .from(allowedUsers)
    .where(eq(allowedUsers.isActive, true))
    .orderBy(desc(allowedUsers.isAdmin), asc(allowedUsers.createdAt), asc(allowedUsers.displayName));
  return rows.map((row) => ({ ...row, isYou: row.id === user.id }));
}

const newAccess = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.email().trim().toLowerCase().max(200),
  isAdmin: z.boolean(),
});

export type AccessResult = { ok: true; entries: AccessEntry[] } | { ok: false; reason?: "exists" };

/**
 * Lets a Google account log in. One that had access before (and was removed) gets it back,
 * with the new name. Someone who has access already is left as they are (their name and role are
 * changed in the list), so nobody loses the admin role this way, not even you.
 */
export async function addAccess(name: string, email: string, isAdmin = false): Promise<AccessResult> {
  await requireAdmin();
  const parsed = newAccess.safeParse({ name, email, isAdmin });
  if (!parsed.success) return { ok: false };
  const added = await db
    .insert(allowedUsers)
    .values({ displayName: parsed.data.name, email: parsed.data.email, isAdmin: parsed.data.isAdmin })
    .onConflictDoUpdate({
      target: allowedUsers.email,
      set: { displayName: parsed.data.name, isActive: true, isAdmin: parsed.data.isAdmin },
      setWhere: eq(allowedUsers.isActive, false),
    })
    .returning({ id: allowedUsers.id });
  if (added.length === 0) return { ok: false, reason: "exists" };
  revalidatePath("/settings/access");
  return { ok: true, entries: await listAccess() };
}

/**
 * Takes the access away at once (the login is checked on every request). Not your own, so
 * nobody locks themselves out. Kept as inactive, not deleted: what they made stays theirs.
 */
export async function removeAccess(id: string): Promise<AccessResult> {
  const user = await requireAdmin();
  const target = z.uuid().parse(id);
  if (target === user.id) return { ok: false };
  await db.update(allowedUsers).set({ isActive: false }).where(eq(allowedUsers.id, target));
  revalidatePath("/settings/access");
  return { ok: true, entries: await listAccess() };
}

/**
 * Renames someone, and makes them admin or not. Your own admin role can't be taken away (so there
 * is always an admin left); your own name can be changed.
 */
export async function updateAccess(id: string, name: string, isAdmin: boolean): Promise<AccessResult> {
  const user = await requireAdmin();
  const parsed = z
    .object({ id: z.uuid(), name: z.string().trim().min(1).max(60), isAdmin: z.boolean() })
    .safeParse({ id, name, isAdmin });
  if (!parsed.success) return { ok: false };
  const self = parsed.data.id === user.id;
  await db
    .update(allowedUsers)
    .set({ displayName: parsed.data.name, isAdmin: self ? true : parsed.data.isAdmin })
    .where(eq(allowedUsers.id, parsed.data.id));
  revalidatePath("/settings/access");
  return { ok: true, entries: await listAccess() };
}
