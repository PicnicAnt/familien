"use client";

import { useEffect, useState } from "react";
import { Character } from "@/components/meadow-character";
import type { LookId } from "@/lib/looks";

export type Searcher = { id: string; name: string; color: string; looks: LookId[]; scale: number; line: string };

/** How long each one is shown before the next takes over. */
const TURN_MS = 3500;

/** One of the family at a time, looking for the page and saying so; then the next. */
export function SearchParty({ members }: { members: Searcher[] }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (members.length < 2) return;
    const timer = setInterval(() => setTurn((value) => value + 1), TURN_MS);
    return () => clearInterval(timer);
  }, [members.length]);

  const member = members[turn % members.length];
  return (
    <div aria-live="polite" className="flex h-56 items-end justify-center">
      {/* A new key each turn: the pop-up animation plays again. */}
      <div key={turn} className="not-found-member flex w-48 flex-col items-center gap-2">
        <p className="not-found-bubble relative rounded-2xl bg-white px-3 py-2 text-sm leading-snug text-stone-800 shadow-sm ring-1 ring-stone-200">
          {member.line}
        </p>
        <div style={{ transform: `scale(${member.scale * 1.6})`, transformOrigin: "bottom center" }} className="mt-4">
          {/* Standing still: no props (they belong to the meadow's activities). */}
          <Character name={member.name} color={member.color} activities={[]} looks={member.looks} />
        </div>
        <span className="text-sm font-medium text-stone-600">{member.name}</span>
      </div>
    </div>
  );
}
