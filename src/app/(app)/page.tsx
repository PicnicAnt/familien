import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Card } from "@/components/card";
import { CalendarProblem, EventDays } from "@/components/event-days";
import { Greeting, WeatherPill } from "@/components/sky";
import { getCalendarEvents, groupByDay } from "@/lib/calendar";
import { formatFullDate } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { getShoppingOverview } from "@/lib/lists";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";

/** How many items each shopping list shows on the overview. */
const PREVIEW = 4;

export default async function OverviewPage() {
  const user = await requireUser();
  const [shoppingLists, family, calendar] = await Promise.all([
    getShoppingOverview(PREVIEW),
    getFamilyMembers(),
    getCalendarEvents(),
  ]);
  const firstName = user.name.split(" ")[0];
  // The next week, at most a few days, so the overview stays short.
  const upcomingDays = calendar.status === "ok" ? groupByDay(calendar.events, 7).slice(0, 3) : [];

  return (
    <div className="space-y-5">
      {/* Room on the right for the sun or moon in the sky. */}
      <div className="pr-24">
        <p className="text-stone-600 first-letter:uppercase">{formatFullDate(new Date())}</p>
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
        {calendar.status !== "ok" ? (
          <CalendarProblem result={calendar} />
        ) : upcomingDays.length === 0 ? (
          <p className="text-sm text-stone-500">{strings.calendar.emptySoon}</p>
        ) : (
          <EventDays days={upcomingDays} />
        )}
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
