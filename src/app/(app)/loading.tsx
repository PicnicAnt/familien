import { Bone, CardSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function OverviewLoading() {
  return (
    <div className="space-y-5" role="status" aria-label={strings.loading}>
      <div className="space-y-2 pr-24">
        <Bone className="h-4 w-40" />
        <Bone className="h-9 w-56" />
        <Bone className="h-7 w-28 rounded-full" />
      </div>
      <CardSkeleton title={strings.overview.upcomingEvents} icon="calendar" lines={4} />
      <CardSkeleton lines={2} />
    </div>
  );
}
