import { cacheLife } from "next/cache";
import "server-only";
import { JWT } from "google-auth-library";
import { TIME_ZONE, addDaysIso, todayIso } from "@/lib/dates";

/**
 * The family's Google Calendar ("Familie"), read through a service account that the
 * calendar is shared with ("See all event details"). Read-only.
 *
 * Env: GOOGLE_CALENDAR_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.
 */
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
/** Events are cached this long per server instance, so page loads don't each call Google. */
const CACHE_MS = 5 * 60 * 1000;
/** How far ahead events are fetched. Pages show a part of this. */
const DAYS_AHEAD = 60;

export type CalendarEvent = {
  id: string;
  title: string;
  location: string | null;
  allDay: boolean;
  /** ISO time for timed events. */
  start: string | null;
  end: string | null;
  /** First and last day the event covers, "YYYY-MM-DD" in Copenhagen time. */
  startDay: string;
  endDay: string;
  url: string | null;
};

export type CalendarResult =
  | { status: "ok"; events: CalendarEvent[] }
  | { status: "not-configured" }
  | { status: "error"; reason: "not-shared" | "auth" | "other" };

type GoogleDateTime = { date?: string; dateTime?: string };
type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start: GoogleDateTime;
  end: GoogleDateTime;
};

let cache: { at: number; events: CalendarEvent[] } | null = null;
let client: JWT | null = null;

function config() {
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim();
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  // Env vars often hold the key with literal "\n"; the JSON key file has real line breaks.
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!calendarId || !email || !key) return null;
  return { calendarId, email, key };
}

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const dayOf = (iso: string) => dayFormat.format(new Date(iso));

function toEvent(event: GoogleEvent): CalendarEvent {
  const allDay = Boolean(event.start.date);
  // All-day end dates are exclusive in Google ("2026-12-15" for one day on the 14th).
  const startDay = allDay ? event.start.date! : dayOf(event.start.dateTime!);
  let endDay = allDay ? addDaysIso(event.end.date!, -1) : dayOf(event.end.dateTime!);
  // A timed event ending exactly at midnight belongs to the day before.
  if (!allDay && event.end.dateTime && endDay > startDay) {
    const end = new Date(event.end.dateTime);
    if (dayOf(new Date(end.getTime() - 1).toISOString()) !== endDay) endDay = addDaysIso(endDay, -1);
  }
  return {
    id: event.id,
    title: event.summary?.trim() || "(Uden titel)",
    location: event.location?.trim() || null,
    allDay,
    start: event.start.dateTime ?? null,
    end: event.end.dateTime ?? null,
    startDay,
    endDay: endDay < startDay ? startDay : endDay,
    url: event.htmlLink ?? null,
  };
}

async function fetchEvents(settings: NonNullable<ReturnType<typeof config>>): Promise<CalendarEvent[]> {
  client ??= new JWT({ email: settings.email, key: settings.key, scopes: [SCOPE] });
  const { token } = await client.getAccessToken();
  if (!token) throw new CalendarError("auth");

  const now = new Date();
  // From the start of today, so today's earlier events still show.
  const timeMin = new Date(`${todayIso(now)}T00:00:00Z`);
  timeMin.setUTCHours(timeMin.getUTCHours() - 2);
  const timeMax = new Date(now.getTime() + DAYS_AHEAD * 24 * 60 * 60 * 1000);

  const events: GoogleEvent[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      timeZone: TIME_ZONE,
      maxResults: "250",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(settings.calendarId)}/events?${params}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    if (response.status === 404 || response.status === 403) throw new CalendarError("not-shared");
    if (response.status === 401) throw new CalendarError("auth");
    if (!response.ok) throw new Error(`Google Calendar answered ${response.status}`);
    const body = (await response.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
    events.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken && events.length < 1000);

  const today = todayIso(now);
  return events
    .filter((event) => event.status !== "cancelled" && (event.start.date || event.start.dateTime))
    .map(toEvent)
    // timeMin is a little early to be safe about time zones: drop what ended before today.
    .filter((event) => event.endDay >= today);
}

class CalendarError extends Error {
  constructor(readonly reason: "not-shared" | "auth") {
    super(`Google Calendar: ${reason}`);
  }
}

/**
 * Upcoming events from the family calendar. Never throws. Cached for a few minutes, so pages
 * (and the menu's prefetches) don't wait for Google.
 */
export async function getCalendarEvents(): Promise<CalendarResult> {
  "use cache";
  cacheLife("minutes");
  return fetchCalendarEvents();
}

/** Fetches the events, keeping the last good ones for when Google fails. */
async function fetchCalendarEvents(): Promise<CalendarResult> {
  const settings = config();
  if (!settings) return { status: "not-configured" };
  if (cache && Date.now() - cache.at < CACHE_MS) return { status: "ok", events: cache.events };
  try {
    const events = await fetchEvents(settings);
    cache = { at: Date.now(), events };
    return { status: "ok", events };
  } catch (error) {
    console.error("Fetching the family calendar failed:", error);
    // Better slightly old events than none.
    if (cache) return { status: "ok", events: cache.events };
    if (error instanceof CalendarError) return { status: "error", reason: error.reason };
    const message = error instanceof Error ? error.message : "";
    if (/invalid_grant|private key|PEM|DECODER/i.test(message)) return { status: "error", reason: "auth" };
    return { status: "error", reason: "other" };
  }
}

export type CalendarDay = { day: string; events: CalendarEvent[] };

/**
 * Events grouped by day for the next `days` days (today included). An event spanning
 * several days shows on each of them; all-day events come first.
 */
export function groupByDay(events: CalendarEvent[], days: number, now = new Date()): CalendarDay[] {
  const today = todayIso(now);
  const last = addDaysIso(today, days - 1);
  const result: CalendarDay[] = [];
  for (let day = today; day <= last; day = addDaysIso(day, 1)) {
    const onDay = events
      .filter((event) => event.startDay <= day && event.endDay >= day)
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.start ?? "").localeCompare(b.start ?? ""));
    if (onDay.length > 0) result.push({ day, events: onDay });
  }
  return result;
}
