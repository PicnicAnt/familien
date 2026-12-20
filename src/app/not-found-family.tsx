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
  const size = member.scale * 1.6;
  return (
    <div aria-live="polite" className="flex h-56 items-end justify-center">
      {/* A new key each turn: the pop-up animation plays again. */}
      <div key={turn} className="not-found-member flex w-48 flex-col items-center gap-2">
        <p className="not-found-bubble relative mb-2 max-w-48 rounded-2xl bg-lilac px-3 py-2 text-sm leading-snug font-medium text-night shadow-md">
          {member.line}
        </p>
        {/* The figure is drawn 40 × 58; the slot takes its scaled size, so the bubble sits just
            above the head, whoever is talking. */}
        <div className="relative" style={{ width: 40 * size, height: 58 * size }}>
          <div className="absolute bottom-0 left-1/2" style={{ transform: `translateX(-50%) scale(${size})`, transformOrigin: "bottom center" }}>
            {/* Standing still: no props (they belong to the meadow's activities). */}
            <Character name={member.name} color={member.color} activities={[]} looks={member.looks} />
          </div>
        </div>
        <span className="text-sm font-medium text-stone-600">{member.name}</span>
      </div>
    </div>
  );
}
