import { Bone, CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function MealsLoading() {
  return (
    <PageSkeleton title={strings.meals.title} icon="meals">
      <div className="flex items-center justify-between">
        <Bone className="h-12 w-40 rounded-xl" />
        <Bone className="h-9 w-28" />
      </div>
      <CardSkeleton lines={5} />
      <CardSkeleton lines={3} />
    </PageSkeleton>
  );
}
