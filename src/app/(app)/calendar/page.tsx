import { PageTitle } from "@/components/page-icons";
import { Card } from "@/components/card";
import { Fresh } from "@/components/fresh";
import { CalendarProblem, EventDays } from "@/components/event-days";
import { getCalendarEvents, groupByDay } from "@/lib/calendar";
import { pageTime } from "@/lib/clock";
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
  const [result, now] = await Promise.all([getCalendarEvents(), pageTime()]);

  return (
    <div className="space-y-6">
      <Fresh />
      <PageTitle icon="calendar">{strings.calendar.title}</PageTitle>
      <Card title={strings.overview.upcomingEvents}>
        {result.status !== "ok" ? (
          <CalendarProblem result={result} />
        ) : (
          (() => {
            const days = groupByDay(result.events, DAYS, new Date(now));
            return days.length === 0 ? (
              <p className="text-sm text-stone-500">{strings.calendar.empty(DAYS)}</p>
            ) : (
              <EventDays days={days} now={now} />
            );
          })()
        )}
      </Card>
    </div>
  );
}
