import Link from "next/link";
import { Card } from "@/components/card";
import { CalendarProblem, EventDays } from "@/components/event-days";
import { getCalendarEvents, groupByDay } from "@/lib/calendar";
import { formatFullDate } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { getShoppingOverview } from "@/lib/lists";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";

export default async function OverviewPage() {
  const user = await requireUser();
  const [shoppingLists, family, calendar] = await Promise.all([
    getShoppingOverview(),
    getFamilyMembers(),
    getCalendarEvents(),
  ]);
  // The next week, at most a few days, so the overview stays short.
  const upcomingDays = calendar.status === "ok" ? groupByDay(calendar.events, 7).slice(0, 3) : [];
  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {strings.overview.greeting(firstName)}
        </h1>
        <p className="mt-1 text-stone-600 first-letter:uppercase">{formatFullDate(new Date())}</p>
      </div>

      <Card
        title={strings.overview.upcomingEvents}
        action={
          <Link href="/calendar" className="text-sm text-stone-500 hover:text-stone-900">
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

      <Card title={strings.overview.shopping}>
        {shoppingLists.length === 0 ? (
          <p className="text-sm text-stone-500">{strings.overview.noShoppingList}</p>
        ) : (
          <ul className="space-y-2">
            {shoppingLists.map((list) => (
              <li key={list.id}>
                <Link
                  href={`/lists/${list.id}`}
                  className="block rounded-xl bg-stone-50 px-4 py-3 hover:bg-stone-100"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{list.name}</span>
                    <span className="text-sm text-stone-500">
                      {strings.overview.openItems(list.openCount)}
                    </span>
                  </span>
                  {list.preview.length > 0 && (
                    <span className="mt-1 block truncate text-sm text-stone-600">
                      {list.preview
                        .map((item) => (item.emoji ? `${item.text} ${item.emoji}` : item.text))
                        .join(", ")}
                      {list.openCount > list.preview.length && " …"}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={strings.overview.family}
        action={
          <Link href="/family" className="text-sm text-stone-500 hover:text-stone-900">
            {strings.family.edit}
          </Link>
        }
      >
        <ul className="flex flex-wrap gap-2">
          {family.map((member) => (
            <li
              key={member.id}
              className="flex items-center gap-2 rounded-full bg-stone-50 py-1 pr-3 pl-1 text-sm ring-1 ring-stone-200"
              title={strings.roles[member.role]}
            >
              <span
                aria-hidden
                className="flex size-6 items-center justify-center rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: member.color }}
              >
                {member.name[0]}
              </span>
              {member.name}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
