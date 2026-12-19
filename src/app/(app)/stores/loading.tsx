import { Bone, PageSkeleton } from "@/components/skeleton";
import { strings } from "@/lib/strings";

export default function StoresLoading() {
  return (
    <PageSkeleton title={strings.stores.title} icon="stores" intro={strings.stores.intro}>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Bone key={index} className="h-10 w-24 rounded-full" />
        ))}
      </div>
      <Bone className="h-12 w-full" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Bone key={index} className="h-48 rounded-2xl" />
        ))}
      </div>
    </PageSkeleton>
  );
}
