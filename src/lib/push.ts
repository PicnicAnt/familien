import "server-only";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import webpush from "web-push";
import { db, schema } from "@/lib/db";

/** Push is set up when the keys are there (see .env.example); without them timers stay in the page. */
export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let ready = false;
function setUp() {
  if (ready) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "https://github.com/PicnicAnt/familien",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  ready = true;
}

type Message = { title: string; body: string; url: string; tag: string };

/** Sends one message to every phone the user has; drops phones that are gone. */
export async function pushToUser(userId: string, message: Message): Promise<number> {
  setUp();
  const subscriptions = await db
    .select()
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.userId, userId));
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          JSON.stringify(message),
          // A timer is worth nothing late: high urgency, and dropped after 10 minutes.
          { TTL: 600, urgency: "high" },
        );
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(row.id);
        else console.error("Push failed", status, error);
      }
    }),
  );
  if (gone.length > 0) {
    await db.delete(schema.pushSubscriptions).where(inArray(schema.pushSubscriptions.id, gone));
  }
  return sent;
}

/**
 * Sends the timers that end within `windowMs`: each waits until its own end, so a job run once
 * a minute rings on the second. Returns how many went out.
 */
export async function sendDueTimers(windowMs = 60_000): Promise<number> {
  const until = new Date(Date.now() + windowMs);
  const due = await db
    .select()
    .from(schema.cookTimers)
    .where(and(isNull(schema.cookTimers.sentAt), lte(schema.cookTimers.endsAt, until)));
  // Long gone (the job was down): not worth ringing about any more.
  const stale = Date.now() - 10 * 60_000;
  const results = await Promise.all(
    due.map(async (timer) => {
      const wait = timer.endsAt.getTime() - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      // Paused or stopped while waiting: the row is gone, and it must not ring.
      const [claimed] = await db
        .update(schema.cookTimers)
        .set({ sentAt: new Date() })
        .where(and(eq(schema.cookTimers.id, timer.id), isNull(schema.cookTimers.sentAt)))
        .returning({ id: schema.cookTimers.id });
      if (!claimed || timer.endsAt.getTime() < stale) return 0;
      await pushToUser(timer.userId, { title: timer.title, body: timer.body, url: timer.url, tag: timer.id });
      return 1;
    }),
  );
  // Old rows are only history.
  await db.delete(schema.cookTimers).where(lte(schema.cookTimers.endsAt, new Date(Date.now() - 24 * 3600_000)));
  return results.reduce<number>((sum, value) => sum + value, 0);
}
