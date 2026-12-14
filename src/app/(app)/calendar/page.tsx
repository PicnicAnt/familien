import { Card } from "@/components/card";
import { Fresh } from "@/components/fresh";
import { CalendarProblem, EventDays } from "@/components/event-days";
import { getCalendarEvents, groupByDay } from "@/lib/calendar";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { Suspense } from "react";
import CalendarLoading from "./loading";

const DAYS = 30;

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function CalendarPage() {
  return (
    <Suspense fallback={<CalendarLoading />}>
      <CalendarContent />
    </Suspense>
  );
}

async function CalendarContent() {
  await requireUser();
  const result = await getCalendarEvents();

  return (
    <div className="space-y-6">
      <Fresh />
      <h1 className="text-2xl font-semibold tracking-tight">{strings.calendar.title}</h1>
      <Card title={strings.overview.upcomingEvents}>
        {result.status !== "ok" ? (
          <CalendarProblem result={result} />
        ) : (
          (() => {
            const days = groupByDay(result.events, DAYS);
            return days.length === 0 ? (
              <p className="text-sm text-stone-500">{strings.calendar.empty(DAYS)}</p>
            ) : (
              <EventDays days={days} />
            );
          })()
        )}
      </Card>
    </div>
  );
}
