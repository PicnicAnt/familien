import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { Card } from "@/components/card";
import { Fresh } from "@/components/fresh";
import { Bone } from "@/components/skeleton";
import { CalendarProblem, EventDays } from "@/components/event-days";
import { Greeting, WeatherPill } from "@/components/sky";
import { getCalendarEvents, groupByDay } from "@/lib/calendar";
import { pageTime } from "@/lib/clock";
import { addDaysIso, formatFullDate, formatWeekday, todayIso } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { getShoppingOverview } from "@/lib/lists";
import { getCachedMealPlan } from "@/lib/meals";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import OverviewLoading from "./loading";

/** How many items each shopping list shows on the overview. */
const PREVIEW = 4;
/** How many days of the meal plan the overview shows, from today. */
const MEAL_DAYS = 3;

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function OverviewPage() {
  return (
    <Suspense fallback={<OverviewLoading />}>
      <OverviewContent />
    </Suspense>
  );
}

async function OverviewContent() {
  const user = await requireUser();
  const now = await pageTime();
  const today = todayIso(new Date(now));
  const [shoppingLists, family, meals] = await Promise.all([
    getShoppingOverview(PREVIEW),
    getFamilyMembers(),
    getCachedMealPlan(today, MEAL_DAYS),
  ]);
  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-5">
      {/* Room on the right for the sun or moon in the sky. */}
      <div className="pr-24">
        <p className="text-stone-800 first-letter:uppercase">{formatFullDate(new Date(now))}</p>
        <Greeting name={firstName} />
        <WeatherPill />
      </div>

      <Card
        title={strings.overview.upcomingEvents}
        action={
          <Link href="/calendar" className="text-sm font-medium text-lilac hover:underline">
            {strings.overview.seeAll}
          </Link>
        }
      >
        {/* Google can be slow: the rest of the page doesn't wait for it. */}
        <Suspense fallback={<EventsSkeleton />}>
          <UpcomingEvents />
        </Suspense>
      </Card>

      {shoppingLists.length === 0 ? (
        <Card title={strings.overview.shopping}>
          <p className="text-sm text-stone-500">{strings.overview.noShoppingList}</p>
        </Card>
      ) : (
        shoppingLists.map((list) => (
          <Card
            key={list.id}
            title={list.name}
            action={
              <Link href={`/lists/${list.id}`} className="text-sm font-medium text-lilac hover:underline">
                {strings.overview.openItems(list.openCount)}
              </Link>
            }
          >
            {list.preview.length > 0 && (
              <Link href={`/lists/${list.id}`} className="flex flex-wrap items-center gap-1.5">
                {list.preview.map((item) => (
                  <span key={item.id} className="rounded-full bg-stone-100/80 px-3 py-1.5 text-sm">
                    {item.text}
                    {item.emoji && <span className="ml-1">{item.emoji}</span>}
                  </span>
                ))}
                {list.openCount > list.preview.length && (
                  <span className="px-1 text-sm text-stone-500">
                    {strings.overview.more(list.openCount - list.preview.length)}
                  </span>
                )}
              </Link>
            )}
          </Card>
        ))
      )}

      <Card
        title={strings.overview.meals}
        action={
          <Link href="/meals" className="text-sm font-medium text-lilac hover:underline">
            {strings.overview.seeMealPlan}
          </Link>
        }
      >
        <ul className="space-y-2.5">
          {meals.slice(0, MEAL_DAYS).map((day) => (
            <li key={day.date}>
              <Link href="/meals" className="flex items-baseline gap-3">
                <span
                  className={`w-20 shrink-0 text-sm font-semibold first-letter:uppercase ${
                    day.date === today ? "text-mint" : "text-lilac"
                  }`}
                >
                  {mealDayLabel(day.date, today)}
                </span>
                {day.dish ? (
                  <span className="min-w-0 font-medium break-words">{day.dish}</span>
                ) : (
                  <span className="text-sm text-stone-500">{strings.overview.noDish}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Fresh />
      <nav aria-label={strings.family.edit} className="flex flex-wrap gap-2">
        {family.map((member) => (
          <Link
            key={member.id}
            href={`/family#member-${member.id}`}
            aria-label={strings.family.preferencesFor(member.name)}
            className="flex min-h-11 items-center gap-2 rounded-full border border-[rgba(255,255,255,0.12)] bg-night/50 py-1 pr-4 pl-1 text-sm font-medium backdrop-blur-md hover:bg-night/80"
          >
            <Avatar name={member.name} color={member.color} size="lg" />
            {member.name}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** The next week, at most a few days, so the overview stays short. */
async function UpcomingEvents() {
  const [calendar, now] = await Promise.all([getCalendarEvents(), pageTime()]);
  if (calendar.status !== "ok") return <CalendarProblem result={calendar} />;
  const days = groupByDay(calendar.events, 7, new Date(now)).slice(0, 3);
  if (days.length === 0) return <p className="text-sm text-stone-500">{strings.calendar.emptySoon}</p>;
  return <EventDays days={days} now={now} />;
}

function EventsSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label={strings.loading}>
      {[0, 1].map((day) => (
        <div key={day} className="space-y-2">
          <Bone className="h-3.5 w-20" />
          <Bone className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

/** "I dag", "I morgen" or the weekday. */
function mealDayLabel(date: string, today: string): string {
  if (date === today) return strings.calendar.today;
  if (date === addDaysIso(today, 1)) return strings.calendar.tomorrow;
  // Only the weekday ("onsdag"): the next few days need no date.
  return formatWeekday(`${date}T12:00:00Z`).split(" ")[0];
}
