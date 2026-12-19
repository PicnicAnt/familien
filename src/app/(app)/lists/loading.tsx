import { Bone, PageSkeleton } from "@/components/skeleton";
import { ListIcon } from "@/components/list-icons";
import { strings } from "@/lib/strings";

export default function ListsLoading() {
  return (
    <PageSkeleton title={strings.lists.title} icon={<ListIcon icon="list" size={26} />} gap="space-y-6">
      <div className="space-y-2">
        {Array.from({ length: 3 }, (_, index) => (
          <Bone key={index} className="h-17 rounded-2xl" />
        ))}
      </div>
    </PageSkeleton>
  );
}
