import { CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function FamilyLoading() {
  return (
    <PageSkeleton title={strings.family.title} icon="members" intro={strings.family.intro}>
      {/* The members, folded (see preferences-form.tsx). */}
      {Array.from({ length: 4 }, (_, index) => (
        <CardSkeleton key={index} lines={0} />
      ))}
    </PageSkeleton>
  );
}
