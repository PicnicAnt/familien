"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/session";

const subscription = z.object({
  // The browser's push service: always https on a named host.
  endpoint: z.url({ protocol: /^https$/, hostname: z.regexes.domain }).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** Remembers this phone for push messages (again: the keys may have changed). */
export async function savePushSubscription(input: z.input<typeof subscription>): Promise<void> {
  const user = await requireUser();
  const { endpoint, keys } = subscription.parse(input);
  await db
    .insert(schema.pushSubscriptions)
    .values({ userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth },
    });
}

const timer = z.object({
  endsAt: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(300),
  url: z.string().startsWith("/").max(300),
});

/** A cooking timer was started: a push message goes out when it ends. Returns its id. */
export async function scheduleCookTimer(input: z.input<typeof timer>): Promise<string> {
  const user = await requireUser();
  const values = timer.parse(input);
  const [row] = await db
    .insert(schema.cookTimers)
    .values({ userId: user.id, endsAt: new Date(values.endsAt), title: values.title, body: values.body, url: values.url })
    .returning({ id: schema.cookTimers.id });
  return row.id;
}

/** Paused or stopped: no message. */
export async function cancelCookTimer(id: string): Promise<void> {
  const user = await requireUser();
  await db
    .delete(schema.cookTimers)
    .where(and(eq(schema.cookTimers.id, z.uuid().parse(id)), eq(schema.cookTimers.userId, user.id)));
}
