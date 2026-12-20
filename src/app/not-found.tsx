import Link from "next/link";
import { Suspense } from "react";
import { Character } from "@/components/meadow-character";
import "@/components/meadow.css";
import { isLookId } from "@/lib/looks";
import { getFamilyMembers } from "@/lib/family";
import { getCurrentUser } from "@/lib/session";
import { strings } from "@/lib/strings";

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
        <SearchParty />
      </Suspense>
      <Link href="/" className="rounded-xl bg-lilac px-4 py-2.5 font-semibold text-night hover:bg-lilac/90">
        {t.backHome}
      </Link>
    </main>
  );
}

async function SearchParty() {
  if (!(await getCurrentUser())) return null;
  const members = await getFamilyMembers();
  if (members.length === 0) return null;
  let adult = 0;
  let child = 0;
  return (
    <ul className="flex max-w-full flex-wrap items-end justify-center gap-x-3 gap-y-6 px-2">
      {members.map((member, index) => {
        const lines = member.role === "child" ? t.childLines : t.adultLines;
        const line = lines[(member.role === "child" ? child++ : adult++) % lines.length];
        // Drawn for 175 cm; everyone as tall as they are.
        const scale = Math.min(Math.max((member.heightCm ?? (member.role === "child" ? 120 : 170)) / 175, 0.55), 1.15);
        return (
          <li
            key={member.id}
            className="not-found-member flex w-24 flex-col items-center gap-2"
            style={{ animationDelay: `${index * 0.25}s` }}
          >
            <p className="not-found-bubble relative rounded-2xl bg-white px-2.5 py-1.5 text-xs leading-snug text-stone-800 shadow-sm ring-1 ring-stone-200">
              {line}
            </p>
            <div style={{ transform: `scale(${scale * 1.3})`, transformOrigin: "bottom center" }} className="mt-2">
              <Character
                name={member.name}
                color={member.color}
                // Standing still: no props (they belong to the meadow's activities).
                activities={[]}
                looks={member.looks.filter(isLookId)}
              />
            </div>
            <span className="text-xs font-medium text-stone-600">{member.name}</span>
          </li>
        );
      })}
    </ul>
  );
}
