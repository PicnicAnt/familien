import { PageTitle, type PageIconName } from "@/components/page-icons";
import Link from "next/link";
import { strings } from "@/lib/strings";

/** Title and intro of a page under Indstillinger, with the way back. */
export function SubpageHeader({ title, intro, icon }: { title: string; intro?: string; icon: PageIconName }) {
  return (
    <div>
      <Link
        href="/settings"
        className="sky-chip mb-3 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 18l-6-6 6-6" />
        </svg>
        {strings.settings.back}
      </Link>
      <PageTitle icon={icon}>{title}</PageTitle>
      {intro && <p className="mt-1 text-sm text-stone-800">{intro}</p>}
    </div>
  );
}
