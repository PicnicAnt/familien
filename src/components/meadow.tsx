"use client";

import { useEffect, useRef } from "react";
import { useSky } from "@/components/sky";
import { Character } from "@/components/meadow-character";
import { GroundWeather, SnowCover } from "@/components/meadow-weather";
import type { ActivityId } from "@/lib/activities";
import { lookCondition, type LookCondition, type LookId } from "@/lib/looks";
import type { SkyPhase } from "@/lib/sky";
import "./meadow.css";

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

/**
 * The strip of grass, with the weather on it (meadow-weather.tsx). Painted at once,
 * before the family (which needs the login) streams in; the weather shows once known.
 */
export function Grass() {
  const { phase, weather } = useSky();
  const grass = GRASS[phase];
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 -z-10">
        <div className="h-3.5 bg-repeat-x" style={{ backgroundImage: bladesImage(grass.blade), backgroundSize: "48px 14px" }} />
        <div
          // Down behind the phone's menu, so the grass never ends in mid-air.
          className="h-[calc(140px+env(safe-area-inset-bottom))] transition-colors duration-1000 sm:h-[84px]"
          style={{ background: `linear-gradient(180deg, ${grass.top} 0%, ${grass.bottom} 100%)` }}
        />
        {weather?.kind === "snow" && <SnowCover phase={phase} />}
      </div>
      {weather && weather.kind !== "snow" && (
        // The part of the grass that shows above the phone's menu; the family walks over it.
        <div aria-hidden className={`pointer-events-none fixed inset-x-0 -z-10 h-[84px] sm:h-[96px] ${MEADOW_FLOOR}`}>
          <GroundWeather kind={weather.kind} phase={phase} />
        </div>
      )}
    </>
  );
}


export type MeadowMember = {
  id: string;
  name: string;
  color: string;
  role: "adult" | "child";
  activities: ActivityId[];
  looks: LookId[];
};

/**
 * What a member is doing on the meadow: walking and standing still, which everyone does,
 * and the activities picked for them on the family page (src/lib/activities.ts). Each
 * has a pace and a length below, and a look in meadow.css (`[data-activity=…]`).
 */
export type Activity = "walking" | "idle" | ActivityId;

/** How fast an activity moves across the grass (times the member's pace; 0 stays put) and how long it lasts (ms). */
const PACE: Record<Activity, { speed: number; duration: [number, number] }> = {
  walking: { speed: 1, duration: [4000, 12000] },
  idle: { speed: 0, duration: [1200, 4500] },
  swing: { speed: 0, duration: [7000, 15000] },
  football: { speed: 1.6, duration: [5000, 12000] },
  computer: { speed: 0, duration: [8000, 16000] },
  phone: { speed: 0, duration: [6000, 14000] },
  reading: { speed: 0, duration: [8000, 16000] },
  jumprope: { speed: 0, duration: [4000, 9000] },
  kite: { speed: 0.6, duration: [8000, 16000] },
  bike: { speed: 2.4, duration: [5000, 10000] },
  dog: { speed: 1, duration: [6000, 14000] },
  dance: { speed: 0, duration: [4000, 9000] },
  guitar: { speed: 0, duration: [6000, 12000] },
  bubbles: { speed: 0, duration: [5000, 10000] },
  icecream: { speed: 0, duration: [5000, 10000] },
  sleep: { speed: 0, duration: [8000, 18000] },
};

type Walker = {
  /** 0 (left edge) to 1 (right edge). */
  x: number;
  direction: 1 | -1;
  /** The member's own walking pace, pixels per second. */
  speed: number;
  activity: Activity;
  /** When (performance.now) the current activity ends. */
  until: number;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)];

/** After anything comes a short pause; after a pause, a walk or one of the member's own activities. */
function nextActivity(walker: Walker, own: ActivityId[]): Activity {
  if (walker.activity !== "idle") return "idle";
  return own.length > 0 && Math.random() < 0.55 ? pick(own) : "walking";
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
 * The family on the grass, each at their own pace: walking, turning at the edges,
 * pausing, and now and then doing one of their activities. With reduced motion they
 * stand still.
 */
export function Family({ members }: { members: MeadowMember[] }) {
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<(HTMLDivElement | null)[]>([]);
  const { phase, weather } = useSky();
  const conditions = new Set<LookCondition>();
  if (weather?.kind === "rain") conditions.add("rain");
  if (weather?.kind === "clear" && (phase === "morning" || phase === "day")) conditions.add("sun");
  if (weather && (weather.kind === "snow" || weather.temperature <= 2)) conditions.add("cold");

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const start = () => {
      const now = performance.now();
      const walkers: Walker[] = members.map((member, index) => ({
        x: startX(index, members.length),
        direction: index % 2 === 0 ? 1 : -1,
        // Children are quicker.
        speed: member.role === "child" ? random(26, 40) : random(16, 28),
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
            walker.activity = nextActivity(walker, members[index].activities);
            const [min, max] = PACE[walker.activity].duration;
            walker.until = time + random(min, max);
            // Sometimes set off the other way after a pause.
            if (PACE[walker.activity].speed > 0 && Math.random() < 0.4) walker.direction = walker.direction === 1 ? -1 : 1;
          }
          const speed = PACE[walker.activity].speed * walker.speed;
          if (speed > 0) {
            const width = Math.max(track.clientWidth, 1);
            walker.x += (walker.direction * speed * seconds) / width;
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
            <Character
              name={member.name}
              color={member.color}
              activities={member.activities}
              looks={member.looks.filter((look) => {
                const when = lookCondition(look);
                return !when || conditions.has(when);
              })}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
