import { PageIcon, PageTitle, type PageIconName } from "@/components/page-icons";
import type { ReactNode } from "react";
import { strings } from "@/lib/strings";

/**
 * Placeholders shown while a page loads, shaped like the page so nothing jumps when it
 * arrives. Titles that are known up front are shown as real text.
 */
export function Bone({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-xl bg-[rgba(255,255,255,0.07)] ${className}`} />;
}

/** A card frame like Card, with a title (text or a bone) and body lines. */
export function CardSkeleton({ title, icon, lines = 3 }: { title?: string; icon?: PageIconName; lines?: number }) {
  return (
    <section className="rounded-3xl bg-night/60 p-5 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md">
      <div className="mb-3 flex h-7 items-center">
        {title ? (
          <h2 className="flex items-center gap-2 text-lg font-bold">
            {icon && <PageIcon page={icon} size={20} className="shrink-0 text-lilac" />}
            {title}
          </h2>
        ) : (
          <Bone className="h-5 w-32" />
        )}
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: lines }, (_, index) => (
          <Bone key={index} className={`h-4 ${index % 3 === 2 ? "w-1/2" : index % 2 ? "w-2/3" : "w-5/6"}`} />
        ))}
      </div>
    </section>
  );
}

/** The page title as on the real page, plus whatever skeleton follows. */
export function PageSkeleton({
  title,
  icon,
  intro,
  gap = "space-y-4",
  children,
}: {
  title?: string;
  /** The page's heading icon, as on the page itself. */
  icon?: PageIconName | ReactNode;
  intro?: string;
  gap?: string;
  children: ReactNode;
}) {
  return (
    <div className={gap} role="status" aria-label={strings.loading}>
      <div>
        {title ? (
          icon ? <PageTitle icon={icon}>{title}</PageTitle> : <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        ) : (
          <Bone className="h-8 w-44" />
        )}
        {intro && <p className="text-sm text-stone-800">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

/** Rows like a list's items. */
export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[rgba(255,255,255,0.06)] rounded-2xl bg-white ring-1 ring-stone-200">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-12 items-center gap-3 px-4">
          <Bone className="size-6 rounded-full" />
          <Bone className={`h-4 ${index % 3 === 0 ? "w-2/5" : index % 3 === 1 ? "w-1/3" : "w-1/2"}`} />
        </div>
      ))}
    </div>
  );
}
