import { Bone, PageSkeleton, RowsSkeleton } from "@/components/skeleton";

/** A list: the name, the add field and the items. The row of lists is in the layout. */
export default function ListLoading() {
  return (
    <PageSkeleton>
      <div className="flex gap-2">
        <Bone className="h-12 flex-1" />
        <Bone className="h-12 w-20" />
      </div>
      <RowsSkeleton rows={7} />
    </PageSkeleton>
  );
}
