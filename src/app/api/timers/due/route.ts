import { pushConfigured, sendDueTimers } from "@/lib/push";

// Waits for timers ending within the next minute, so it may run close to a minute.
export const maxDuration = 90;

/**
 * Called once a minute by an outside scheduler (see README → "Timer-beskeder") with
 * `Authorization: Bearer $CRON_SECRET`: sends the cooking timers that end within the minute.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!pushConfigured()) return Response.json({ sent: 0, configured: false });
  const sent = await sendDueTimers();
  return Response.json({ sent }, { headers: { "Cache-Control": "no-store" } });
}
