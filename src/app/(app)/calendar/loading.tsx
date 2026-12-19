import { CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function CalendarLoading() {
  return (
    <PageSkeleton title={strings.calendar.title} icon="calendar" gap="space-y-6">
      <CardSkeleton title={strings.overview.upcomingEvents} lines={8} />
    </PageSkeleton>
  );
}
