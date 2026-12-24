"use client";

import { createElement, useEffect, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { Character } from "@/components/meadow-character";
import { DrawingGame } from "@/components/minigame-drawing";
import { MazeGame } from "@/components/minigame-maze";
import type { LookId } from "@/lib/looks";
import { strings } from "@/lib/strings";

/*
 * The minigames under the meadow: juggle a member with the log five times and a hole opens;
 * knock them into it and they fall into a game of their own. Which game is up to the member:
 * add theirs to GAMES under their id or first name; everyone else lands in the placeholder.
 */

/** Who fell in: their looks (hair, beard, glasses …) let a game draw them as on the meadow. */
export type MinigameMember = { id: string; name: string; color: string; looks?: LookId[] };

export type MinigameProps = {
  member: MinigameMember;
  /** The whole family, the member included: a game may bring the others in. */
  family: MinigameMember[];
  /** Back to the meadow: the member climbs out of the hole again. */
  onExit: () => void;
};

/**
 * Each member's own game, by member id or by name (ids differ between the local and the live
 * database; names do not). Those not listed get PlaceholderGame.
 */
const GAMES: Record<string, ComponentType<MinigameProps>> = {
  Birka: DrawingGame,
  Erik: MazeGame,
};

/** Games without a background of their own: they are played on the sky and the grass. */
const SEE_THROUGH = new Set<ComponentType<MinigameProps>>([DrawingGame]);

export function gameFor(member: MinigameMember): ComponentType<MinigameProps> {
  return GAMES[member.id] ?? GAMES[member.name] ?? PlaceholderGame;
}

/** Until a member has a game of their own: who fell in, and the way back. */
function PlaceholderGame({ member, onExit }: MinigameProps) {
  const t = strings.minigame;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="minigame-landing scale-150">
        <Character name={member.name} color={member.color} activities={[]} looks={[]} />
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t.fell(member.name)}</h1>
        <p className="text-stone-600">{t.soon}</p>
      </div>
      <button type="button" onClick={onExit} className="rounded-xl bg-lilac px-4 py-2.5 font-semibold text-night hover:bg-lilac/90">
        {t.back}
      </button>
    </div>
  );
}

/**
 * The game a member fell into, over the whole screen: it opens out from the hole. Escape
 * also leads back.
 */
export function Minigame({ member, family, onExit }: MinigameProps) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === "Escape" && onExit();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onExit]);
  const game = gameFor(member);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={strings.minigame.fell(member.name)}
      className={`minigame fixed inset-0 z-[100] overflow-y-auto overscroll-contain text-stone-900 ${SEE_THROUGH.has(game) ? "minigame-see-through" : "bg-night"}`}
    >
      {createElement(game, { member, family, onExit })}
    </div>,
    document.body,
  );
}
