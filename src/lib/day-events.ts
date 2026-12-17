import { TIME_ZONE } from "@/lib/dates";
import { timeLabel } from "@/components/event-days";
import type { CalendarEvent } from "@/lib/calendar";

/** A calendar event as a meal day shows it. */
export type DayEvent = {
  id: string;
  title: string;
  /** "16.30–17.30", "Hele dagen", "Fra 18.00"… */
  time: string;
  /**
   * Whether it names a family member and is during dinner (17.30–18.00, when the family eats)
   * or all day: then it decides who is home to eat. Never a holiday ("ferie").
   */
  atDinner: boolean;
};

const DINNER_FROM = 17 * 60 + 30;
const DINNER_TILL = 18 * 60;

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE });
/** Minutes after midnight in Copenhagen. */
function minutes(iso: string): number {
  const [hours, mins] = clock.format(new Date(iso)).split(":").map(Number);
  return hours * 60 + mins;
}

function atDinner(event: CalendarEvent, day: string): boolean {
  // An all-day event (a trip, a camp) means someone is away for dinner too.
  if (event.allDay || !event.start || !event.end) return true;
  const from = event.startDay === day ? minutes(event.start) : 0;
  const till = event.endDay === day ? minutes(event.end) : 24 * 60;
  return from < DINNER_TILL && till > DINNER_FROM;
}

/** Whether the title names one of the family, as a whole word ("Emilie frisør", not "Emiliesen"). */
function namesMember(title: string, names: string[]): boolean {
  const words = title.toLocaleLowerCase("da-DK").split(/[^\p{L}]+/u);
  return names.some((name) => words.includes(name.toLocaleLowerCase("da-DK")));
}

/** A holiday ("Juleferie", "Emilie ferie"): time off, not away from dinner. */
function isHoliday(title: string): boolean {
  return title.toLocaleLowerCase("da-DK").includes("ferie");
}

/**
 * Each day's events, all-day first, then by start. Days without events are left out.
 * `names` are the family's first names.
 */
export function eventsByDay(events: CalendarEvent[], days: string[], names: string[]): Record<string, DayEvent[]> {
  const result: Record<string, DayEvent[]> = {};
  for (const day of days) {
    const onDay = events
      .filter((event) => event.startDay <= day && event.endDay >= day)
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.start ?? "").localeCompare(b.start ?? ""));
    if (onDay.length > 0) {
      result[day] = onDay.map((event) => ({
        id: event.id,
        title: event.title,
        time: timeLabel(event, day),
        atDinner: namesMember(event.title, names) && !isHoliday(event.title) && atDinner(event, day),
      }));
    }
  }
  return result;
}
