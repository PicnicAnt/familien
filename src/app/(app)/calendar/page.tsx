import { Card } from "@/components/card";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";

export default async function CalendarPage() {
  await requireUser();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{strings.calendar.title}</h1>
      <Card title={strings.overview.upcomingEvents}>
        <p className="text-sm text-stone-500">{strings.calendar.comingSoon}</p>
      </Card>
    </div>
  );
}
