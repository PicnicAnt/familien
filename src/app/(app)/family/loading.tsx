import { CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function FamilyLoading() {
  return (
    <PageSkeleton title={strings.family.title} intro={strings.family.intro}>
      <CardSkeleton lines={4} />
      <CardSkeleton lines={4} />
    </PageSkeleton>
  );
}
