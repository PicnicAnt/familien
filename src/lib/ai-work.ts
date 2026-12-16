import "server-only";
import { eq, lt } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";

const { aiCancellations } = schema;

/** A token the app sends with AI work, so it can be stopped. */
export const aiToken = z.string().uuid().optional();

/** Whether the app stopped the work with this token: then it must not save its result. */
export async function wasCancelled(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [row] = await db
    .select({ token: aiCancellations.token })
    .from(aiCancellations)
    .where(eq(aiCancellations.token, token))
    .limit(1);
  return row !== undefined;
}

/** Marks the work as stopped, and forgets stops older than a day. */
export async function cancelWork(token: string): Promise<void> {
  await db.insert(aiCancellations).values({ token }).onConflictDoNothing();
  await db.delete(aiCancellations).where(lt(aiCancellations.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
}
