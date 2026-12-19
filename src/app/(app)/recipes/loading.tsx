import { CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function RecipesLoading() {
  return (
    <PageSkeleton title={strings.recipes.title} icon="recipes">
      <CardSkeleton lines={2} />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={2} />
    </PageSkeleton>
  );
}
