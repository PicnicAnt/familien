import { strings } from "@/lib/strings";
import { LOCALE, TIME_ZONE, addDaysIso, formatShortDate, formatWeekday, todayIso } from "@/lib/dates";
import type { CalendarDay, CalendarEvent, CalendarResult } from "@/lib/calendar";

const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const time = (iso: string) => timeFormat.format(new Date(iso));
/** Noon UTC, so the date is the same day in Copenhagen. */
const noon = (day: string) => `${day}T12:00:00Z`;

function dayLabel(day: string, today: string): string {
  if (day === today) return strings.calendar.today;
  if (day === addDaysIso(today, 1)) return strings.calendar.tomorrow;
  return formatWeekday(noon(day));
}

/** "09.00–10.30", "Hele dagen", "Fra 18.00" or "Til 10.00", depending on the day shown. */
export function timeLabel(event: CalendarEvent, day: string): string {
  if (event.allDay || !event.start || !event.end) return strings.calendar.allDay;
  const starts = event.startDay === day;
  const ends = event.endDay === day;
  if (starts && ends) return `${time(event.start)}–${time(event.end)}`;
  if (starts) return strings.calendar.from(time(event.start));
  if (ends) return strings.calendar.until(time(event.end));
  return strings.calendar.allDay;
}

/** `now` is the page's time (ISO), so the page can be prerendered and prefetched. */
export function EventDays({ days, now }: { days: CalendarDay[]; now: string }) {
  const today = todayIso(new Date(now));
  return (
    <ol className="space-y-4">
      {days.map(({ day, events }) => (
        <li key={day} className={day === today ? "text-mint" : "text-lilac"}>
          <h3 className="mb-1.5 text-sm font-semibold first-letter:uppercase">{dayLabel(day, today)}</h3>
          <ul className="space-y-2 border-l-2 border-[rgba(255,255,255,0.12)] pl-4">
            {events.map((event) => (
              <li key={`${event.id}-${day}`} className="relative flex gap-3 text-stone-900">
                <span aria-hidden className={`absolute top-1.5 -left-[23px] size-3 rounded-full ${day === today ? "bg-mint" : "bg-lilac"}`} />
                <span className="w-24 shrink-0 text-sm whitespace-nowrap text-stone-500 tabular-nums">{timeLabel(event, day)}</span>
                <span className="min-w-0">
                  <span className="block font-medium break-words">{event.title}</span>
                  {event.endDay > event.startDay && event.endDay !== day && (
                    <span className="block text-sm text-stone-500">
                      {strings.calendar.untilDate(formatShortDate(noon(event.endDay)))}
                    </span>
                  )}
                  {event.location && (
                    <span className="block truncate text-sm text-stone-500">{event.location}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

/** The message shown instead of events when the calendar can't be read. */
export function CalendarProblem({ result }: { result: Exclude<CalendarResult, { status: "ok" }> }) {
  const text =
    result.status === "not-configured"
      ? strings.calendar.notConfigured
      : strings.calendar.errors[result.reason];
  return <p className="text-sm text-stone-500">{text}</p>;
}
