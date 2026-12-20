import Link from "next/link";
import { Suspense } from "react";
import "@/components/meadow.css";
import { isLookId } from "@/lib/looks";
import { getFamilyMembers } from "@/lib/family";
import { getCurrentUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { SearchParty, type Searcher } from "./not-found-family";

const t = strings.notFound;

/** A page that isn't there: "4🔍4", and the family below, looking for it. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden p-6 text-center">
      <p aria-hidden className="flex items-center gap-1 font-display text-8xl leading-none font-bold text-lilac">
        4
        {/* The 0 is a magnifying glass, looking about. */}
        <svg viewBox="0 0 48 48" className="not-found-glass size-[0.9em] fill-none stroke-current" strokeWidth="5" strokeLinecap="round">
          <circle cx="20" cy="20" r="13" />
          <path d="M30 30l12 12" />
          <path d="M14 15a8 8 0 0 1 6-4" strokeWidth="3" className="opacity-60" />
        </svg>
        4
      </p>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-stone-600">{t.intro}</p>
      </div>
      {/* The family only for someone logged in: their names are not for strangers. */}
      <Suspense fallback={null}>
        <Family />
      </Suspense>
      <Link href="/" className="rounded-xl bg-lilac px-4 py-2.5 font-semibold text-night hover:bg-lilac/90">
        {t.backHome}
      </Link>
    </main>
  );
}

async function Family() {
  if (!(await getCurrentUser())) return null;
  const members = await getFamilyMembers();
  if (members.length === 0) return null;
  let adult = 0;
  let child = 0;
  const searchers: Searcher[] = members.map((member) => {
    const lines = member.role === "child" ? t.childLines : t.adultLines;
    return {
      id: member.id,
      name: member.name,
      color: member.color,
      looks: member.looks.filter(isLookId),
      // Drawn for 175 cm; everyone as tall as they are.
      scale: Math.min(Math.max((member.heightCm ?? (member.role === "child" ? 120 : 170)) / 175, 0.55), 1.15),
      line: lines[(member.role === "child" ? child++ : adult++) % lines.length],
    };
  });
  return <SearchParty members={searchers} />;
}
