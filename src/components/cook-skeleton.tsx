import { Bone } from "@/components/skeleton";

/**
 * Cooking mode while it loads: the same dark screen, header and shape, so a tap on "Lav mad"
 * shows it at once (the route's loading.tsx is prefetched with the link).
 */
export function CookSkeleton() {
  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-night" aria-busy="true">
      <div className="border-b border-stone-200 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Bone className="h-12 w-28" />
        </div>
      </div>
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-6">
        <Bone className="h-10 w-3/4" />
        <Bone className="h-5 w-24" />
        <div className="space-y-3 pt-6">
          {Array.from({ length: 6 }, (_, index) => (
            <Bone key={index} className={`h-12 ${index % 2 ? "w-2/3" : "w-5/6"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
