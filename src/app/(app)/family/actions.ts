"use server";

import { changed } from "@/lib/cache-tags";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACTIVITY_IDS } from "@/lib/activities";
import { db, schema } from "@/lib/db";
import { LOOK_IDS } from "@/lib/looks";
import { MAX_HEIGHT_CM, MIN_HEIGHT_CM } from "@/lib/family-limits";
import { scheduleSchema } from "@/lib/schedule";
import { requireUser } from "@/lib/session";

const settings = z.object({
  memberId: z.uuid(),
  foodAvoids: z.string().trim().max(1000),
  foodLikes: z.string().trim().max(1000),
  favoriteDishes: z.string().trim().max(1000),
  activities: z.array(z.enum(ACTIVITY_IDS)).max(ACTIVITY_IDS.length),
  looks: z.array(z.enum(LOOK_IDS)).max(LOOK_IDS.length),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).transform((value) => value.toLowerCase()),
  heightCm: z.number().int().min(MIN_HEIGHT_CM).max(MAX_HEIGHT_CM).nullable(),
});

/** Saves one family member's food preferences, their colour and height, and what they do and wear on the grass. */
export async function saveMember(input: z.input<typeof settings>): Promise<void> {
  await requireUser();
  const { memberId, activities, looks, ...values } = settings.parse(input);
  await db
    .update(schema.familyMembers)
    .set({ ...values, activities: [...new Set(activities)], looks: [...new Set(looks)] })
    .where(eq(schema.familyMembers.id, memberId));
  changed("family");
  revalidatePath("/family");
}

/** Saves one family member's week (src/lib/schedule.ts): each day sorted by start. */
export async function saveSchedule(memberId: string, schedule: unknown): Promise<void> {
  await requireUser();
  const id = z.uuid().parse(memberId);
  const days = scheduleSchema.parse(schedule).map((day) => [...day].sort((a, b) => a.start.localeCompare(b.start)));
  await db.update(schema.familyMembers).set({ schedule: days }).where(eq(schema.familyMembers.id, id));
  changed("family");
  revalidatePath("/family");
}
