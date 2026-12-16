"use client";

import { useEffect, useRef } from "react";
import { useSky } from "@/components/sky";
import type { SkyPhase } from "@/lib/sky";

/*
 * The meadow at the bottom of the screen: a strip of grass in front of the sky, where the
 * family walks around. Both are fixed to the viewport, behind the content; the app layout
 * leaves room at the bottom of every page so they can be seen once scrolled down.
 *
 * On phones the bottom menu covers the lowest part of the screen, so the meadow starts
 * above it (MEADOW_FLOOR); on wider screens there is no bottom menu.
 */

/** Height of the phone's bottom menu (src/components/nav-links.tsx), safe area included. */
const MEADOW_FLOOR = "bottom-[calc(60px+max(env(safe-area-inset-bottom),0.5rem))] sm:bottom-0";

/** Grass colours by time of day: lit in the day, dim and blue at night. */
const GRASS: Record<SkyPhase, { top: string; bottom: string; blade: string }> = {
  morning: { top: "#3d6b4a", bottom: "#1e3a2c", blade: "#4f8058" },
  day: { top: "#4a8a4f", bottom: "#24502f", blade: "#5fa05f" },
  evening: { top: "#34573f", bottom: "#1a2e26", blade: "#436b4b" },
  night: { top: "#1f3d36", bottom: "#0f2024", blade: "#2a4f44" },
};

/** One tile of grass blades along the top edge, repeated across the screen. */
function bladesImage(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="14" viewBox="0 0 48 14"><path fill="${color}" d="M0 14 L3 5 L5 14 L8 2 L11 14 L14 7 L16 14 L20 1 L23 14 L26 6 L28 14 L32 3 L35 14 L38 8 L40 14 L44 2 L47 14 L48 14 Z"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The strip of grass. Painted at once, before the family (which needs the login) streams in. */
export function Grass() {
  const { phase } = useSky();
  const grass = GRASS[phase];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 -z-10">
      <div className="h-3.5 bg-repeat-x" style={{ backgroundImage: bladesImage(grass.blade), backgroundSize: "48px 14px" }} />
      <div
        // Down behind the phone's menu, so the grass never ends in mid-air.
        className="h-[calc(140px+env(safe-area-inset-bottom))] transition-colors duration-1000 sm:h-[84px]"
        style={{ background: `linear-gradient(180deg, ${grass.top} 0%, ${grass.bottom} 100%)` }}
      />
    </div>
  );
}

export type MeadowMember = { id: string; name: string; color: string; role: "adult" | "child" };

/**
 * What a member is doing on the meadow. Only walking and standing for now; later
 * activities (sleeping, cooking, playing ball …) get their own value here, a rule in
 * `nextActivity` and a look in the CSS (`[data-activity=…]` in globals.css).
 */
export type Activity = "walking" | "idle";

type Walker = {
  /** 0 (left edge) to 1 (right edge). */
  x: number;
  direction: 1 | -1;
  /** Pixels per second while walking. */
  speed: number;
  activity: Activity;
  /** When (performance.now) the current activity ends. */
  until: number;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** The activity after the current one, and how long it lasts (ms). */
function nextActivity(walker: Walker): { activity: Activity; duration: number } {
  if (walker.activity === "walking") return { activity: "idle", duration: random(1200, 4500) };
  return { activity: "walking", duration: random(4000, 12000) };
}

/** A fixed starting spot per member, spread across the meadow (same on server and browser). */
function startX(index: number, count: number) {
  return Math.round(((index + 0.5) / count) * 1000) / 1000;
}

/** How far back on the grass a member walks (px above the meadow's bottom edge). */
function depth(index: number) {
  return [6, 22, 12, 28, 2, 18][index % 6];
}

/**
 * The family walking back and forth on the grass, each at their own pace, turning at the
 * edges and now and then stopping for a moment. With reduced motion they stand still.
 */
export function Family({ members }: { members: MeadowMember[] }) {
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const start = () => {
      const now = performance.now();
      const walkers: Walker[] = members.map((member, index) => ({
        x: startX(index, members.length),
        direction: index % 2 === 0 ? 1 : -1,
        // Children are quicker.
        speed: (member.role === "child" ? random(26, 40) : random(16, 28)),
        activity: index % 3 === 1 ? "idle" : "walking",
        until: now + random(800, 6000),
      }));
      let last = now;
      const step = (time: number) => {
        // Capped, so a tab coming back from the background doesn't jump.
        const seconds = Math.min((time - last) / 1000, 0.1);
        last = time;
        walkers.forEach((walker, index) => {
          const track = tracks.current[index];
          const body = bodies.current[index];
          if (!track || !body) return;
          if (time >= walker.until) {
            const next = nextActivity(walker);
            walker.activity = next.activity;
            walker.until = time + next.duration;
            // Sometimes set off the other way after a pause.
            if (next.activity === "walking" && Math.random() < 0.4) walker.direction = walker.direction === 1 ? -1 : 1;
            if (next.activity === "walking") walker.speed *= random(0.85, 1.15);
          }
          if (walker.activity === "walking") {
            const width = Math.max(track.clientWidth, 1);
            walker.x += (walker.direction * walker.speed * seconds) / width;
            if (walker.x >= 1 || walker.x <= 0) {
              walker.x = Math.min(Math.max(walker.x, 0), 1);
              walker.direction = walker.direction === 1 ? -1 : 1;
            }
          }
          track.style.transform = `translateX(${(walker.x * 100).toFixed(2)}%)`;
          body.dataset.activity = walker.activity;
          body.dataset.direction = walker.direction === 1 ? "right" : "left";
        });
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      bodies.current.forEach((body) => body && (body.dataset.activity = "idle"));
    };

    const update = () => (motion.matches ? stop() : start());
    update();
    motion.addEventListener("change", update);
    return () => {
      motion.removeEventListener("change", update);
      cancelAnimationFrame(frame);
    };
  }, [members]);

  return (
    <div aria-hidden className={`pointer-events-none fixed inset-x-0 -z-10 h-24 ${MEADOW_FLOOR}`}>
      {members.map((member, index) => (
        // The track is the meadow's width minus one character: moving it by 0–100% of its
        // own width walks the character from edge to edge, at any screen size.
        <div
          key={member.id}
          ref={(element) => {
            tracks.current[index] = element;
          }}
          className="absolute left-2 w-[calc(100%-56px)] will-change-transform"
          style={{
            bottom: depth(index),
            // Those further back are drawn behind.
            zIndex: 40 - depth(index),
            transform: `translateX(${startX(index, members.length) * 100}%)`,
          }}
        >
          <div
            ref={(element) => {
              bodies.current[index] = element;
            }}
            data-activity="idle"
            data-direction={index % 2 === 0 ? "right" : "left"}
            className="meadow-walker"
            style={{ transform: `scale(${member.role === "child" ? 0.8 : 1})` }}
          >
            <Character name={member.name} color={member.color} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A small, friendly figure: a round face, a shirt in the member's colour with their initial. */
function Character({ name, color }: { name: string; color: string }) {
  const light = `color-mix(in oklab, ${color} 30%, #fff)`;
  return (
    <svg width="40" height="58" viewBox="0 0 40 58" className="overflow-visible">
      <ellipse cx="20" cy="56" rx="11" ry="2.5" fill="rgba(0,0,0,0.25)" />
      <g className="meadow-bob">
        <line className="meadow-leg meadow-leg-a" x1="16" y1="42" x2="16" y2="54" stroke="#2b2f45" strokeWidth="4" strokeLinecap="round" />
        <line className="meadow-leg meadow-leg-b" x1="24" y1="42" x2="24" y2="54" stroke="#2b2f45" strokeWidth="4" strokeLinecap="round" />
        <line className="meadow-arm meadow-arm-a" x1="10" y1="28" x2="7" y2="38" stroke={color} strokeWidth="4" strokeLinecap="round" />
        <line className="meadow-arm meadow-arm-b" x1="30" y1="28" x2="33" y2="38" stroke={color} strokeWidth="4" strokeLinecap="round" />
        <rect x="9" y="24" width="22" height="21" rx="8" fill={color} />
        <text x="20" y="39" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="inherit">
          {name[0]}
        </text>
        <circle cx="20" cy="13" r="11" fill={light} />
        {/* The face looks the way the member walks. */}
        <g className="meadow-face">
          <circle cx="16.5" cy="12" r="1.5" fill="#1b1e33" />
          <circle cx="23.5" cy="12" r="1.5" fill="#1b1e33" />
          <path d="M16.5 16.5 q3.5 2.6 7 0" stroke="#1b1e33" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <circle cx="13.5" cy="15.5" r="1.6" fill="#ff9aa8" opacity="0.55" />
          <circle cx="26.5" cy="15.5" r="1.6" fill="#ff9aa8" opacity="0.55" />
        </g>
      </g>
    </svg>
  );
}
