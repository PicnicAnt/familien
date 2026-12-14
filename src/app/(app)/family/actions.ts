"use server";

import { changed } from "@/lib/cache-tags";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/session";

const preferences = z.object({
  memberId: z.uuid(),
  foodAvoids: z.string().trim().max(1000),
  foodLikes: z.string().trim().max(1000),
  favoriteDishes: z.string().trim().max(1000),
});

/** Saves one family member's food preferences. */
export async function saveFoodPreferences(input: z.input<typeof preferences>): Promise<void> {
  await requireUser();
  const { memberId, ...values } = preferences.parse(input);
  await db
    .update(schema.familyMembers)
    .set(values)
    .where(eq(schema.familyMembers.id, memberId));
  changed("family");
  revalidatePath("/family");
}
