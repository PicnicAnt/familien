import { z } from "zod";
import { cancelWork } from "@/lib/ai-work";
import { getCurrentUser } from "@/lib/session";

/**
 * Stops AI work started with a token: its result is thrown away rather than saved.
 * A route, not a server action: the app runs server actions one at a time, so a stop
 * sent as an action would only arrive after the work it should stop.
 */
export async function POST(request: Request) {
  if (!(await getCurrentUser())) return new Response(null, { status: 401 });
  const parsed = z.object({ token: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await cancelWork(parsed.data.token);
  return new Response(null, { status: 204 });
}
