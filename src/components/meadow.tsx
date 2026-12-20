"use client";

import { useEffect, useRef } from "react";
import { simulatedNow, useSky, type SkySimulation } from "@/components/sky";
import { Character } from "@/components/meadow-character";
import { GroundWeather, SnowCover } from "@/components/meadow-weather";
import { strings } from "@/lib/strings";
import type { ActivityId } from "@/lib/activities";
import { blockActivities, blockAt, blockFocus, placeOf, scheduleActivities, type Schedule, type SchedulePlace } from "@/lib/schedule";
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
  /** How tall they are (cm); null: a usual height for an adult or a child. */
  heightCm: number | null;
  /** Their week: while something is on, it decides what they do (src/lib/schedule.ts). */
  schedule: Schedule;
};

/** The character is drawn for 175 cm; everyone is scaled from that by their height. */
function sizeOf(member: MeadowMember): number {
  const height = member.heightCm ?? (member.role === "child" ? 120 : 170);
  return Math.min(Math.max(height / 175, 0.4), 1.25);
}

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
  coffee: { speed: 0, duration: [5000, 10000] },
  car: { speed: 3.2, duration: [8000, 16000] },
  bus: { speed: 2.2, duration: [8000, 16000] },
  swim: { speed: 0.7, duration: [8000, 16000] },
};

type Walker = {
  /** 0 (left edge) to 1 (right edge). */
  x: number;
  /** walk: on their own; held: dragged by a finger; fly: thrown, under gravity. */
  mode: "walk" | "held" | "fly";
  /** While held or flying: px from the track's left, px above the ground, px/s, and the tilt. */
  px: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  direction: 1 | -1;
  /** The member's own walking pace, pixels per second. */
  speed: number;
  activity: Activity;
  /** When (performance.now) the current activity ends. */
  until: number;
  /** Hits with the log since they last touched the ground, and when the last one was. */
  chain: number;
  hitAt: number;
  /** The pretend time they last chose by (simulationVersion). */
  seen?: number;
  /** Where their schedule has them: shown over their head ($ at work, letters at school …). */
  place?: SchedulePlace | null;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** Throwing: gravity (px/s²), how much of the speed a bounce keeps, and the fastest throw (px/s). */
/** How fast (px/s) the log must meet a member for the hit to score. */
const MIN_HIT_SPEED = 150;
const GRAVITY = 2600;
const BOUNCE = 0.45;
const WALL_BOUNCE = 0.6;
const MAX_THROW = 4500;
/** How much of their speed two members keep when they bump into each other. */
const COLLISION_BOUNCE = 0.7;
const pick = <T,>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)];

/**
 * After anything comes a short pause; after a pause, a walk or an activity. While their schedule
 * has something on, the activity is the one it calls for (at work or in a lesson they hardly walk
 * about); otherwise one of their own.
 */
function nextActivity(walker: Walker, member: MeadowMember, now: Date): Activity {
  const block = blockAt(member.schedule, now);
  // Asleep or driving: no pauses, they go on until the block ends.
  if (block && blockFocus(block) === 1) return pick(blockActivities(block));
  if (walker.activity !== "idle") return "idle";
  if (block) return Math.random() < blockFocus(block) ? pick(blockActivities(block)) : "walking";
  const own = member.activities;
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

/** Where the best score of the log game is kept, on this device. */
const BEST_KEY = "meadow-log-best";

/** The wooden log: it lies in front, a little way in from the right. */
const LOG = { width: 80, height: 24, depth: 3, startX: 0.62 };

/**
 * The family on the grass, each at their own pace: walking, turning at the edges,
 * pausing, and now and then doing one of their activities. A wooden log lies on the grass: it
 * can be picked up, swung and thrown, and knocks them flying. A game: each hit scores as many
 * points as hits in a row before that member lands, so keeping them in the air pays. With
 * reduced motion they stand still.
 */
export function Family({ members }: { members: MeadowMember[] }) {
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<(HTMLDivElement | null)[]>([]);
  const { phase, weather, simulation } = useSky();
  const conditions = new Set<LookCondition>();
  if (weather?.kind === "rain") conditions.add("rain");
  if (weather?.kind === "clear" && (phase === "morning" || phase === "day")) conditions.add("sun");
  if (weather && (weather.kind === "snow" || weather.temperature <= 2)) conditions.add("cold");

  // The pretend time, for the running animation: a new one makes everyone pick what to do afresh.
  const simulationRef = useRef<SkySimulation>({});
  const simulationVersion = useRef(0);
  useEffect(() => {
    simulationRef.current = simulation;
    simulationVersion.current += 1;
  }, [simulation]);

  const meadowRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let unbind = () => {};

    const start = () => {
      const now = performance.now();
      const walkers: Walker[] = members.map((member, index) => ({
        x: startX(index, members.length),
        mode: "walk",
        px: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        spin: 0,
        direction: index % 2 === 0 ? 1 : -1,
        // Children are quicker.
        speed: member.role === "child" ? random(26, 40) : random(16, 28),
        activity: index % 3 === 1 ? "idle" : "walking",
        until: now + random(800, 6000),
        chain: 0,
        hitAt: 0,
      }));
      // The log, last: it has the same physics, but never walks off by itself.
      const logIndex = members.length;
      walkers.push({
        x: LOG.startX,
        mode: "walk",
        px: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        spin: 0,
        direction: 1,
        speed: 0,
        activity: "idle",
        until: Infinity,
        chain: 0,
        hitAt: 0,
      });
      const depthOf = (index: number) => (index === logIndex ? LOG.depth : depth(index));

      // The game, only while the log is used: a round starts when it is picked up, and ends
      // when a member who was hit lands, or when everything lies still again.
      let points = 0;
      let playing = false;
      let record = false;
      let quietSince = 0;
      let best = Number(localStorage.getItem(BEST_KEY)) || 0;
      const showScore = (text: string | null) => {
        const pill = scoreRef.current;
        if (!pill) return;
        pill.hidden = text === null;
        if (text !== null) pill.textContent = text;
      };
      /** The round is over: its points shown with the record for a moment, then cleared. */
      const endRound = (time: number) => {
        if (points > best) {
          best = points;
          localStorage.setItem(BEST_KEY, String(best));
        }
        showScore(record ? strings.meadow.newRecord(points) : `${strings.meadow.points(points)} · ${strings.meadow.best(best)}`);
        points = 0;
        record = false;
        // Still holding (or throwing) the log: the next round starts at once.
        playing = walkers[logIndex].mode !== "walk";
        quietSince = time;
      };
      /** Picking up the log starts a round: the record is shown, so it is clear there is a game. */
      const startRound = () => {
        if (playing) return;
        playing = true;
        points = 0;
        record = false;
        showScore(best > 0 ? strings.meadow.beat(best) : strings.meadow.hint);
      };
      const scored = (chain: number, index: number) => {
        points += chain;
        if (best > 0 && points > best) record = true;
        const parts = [strings.meadow.points(points), chain > 1 ? strings.meadow.inARow(chain) : null, record ? strings.meadow.record : null];
        showScore(parts.filter(Boolean).join(" · "));
        popUp(index, chain);
      };
      /** "+n" rising from the member who was hit, gone after a moment. */
      const popUp = (index: number, chain: number) => {
        const body = bodies.current[index];
        if (!body) return;
        const rect = body.getBoundingClientRect();
        const pop = document.createElement("div");
        pop.textContent = `+${chain}`;
        pop.className = `meadow-pop${chain > 2 ? " meadow-pop-big" : ""}`;
        pop.style.left = `${rect.left + rect.width / 2}px`;
        pop.style.top = `${rect.top}px`;
        document.body.append(pop);
        pop.addEventListener("animationend", () => pop.remove());
        pops.push(pop);
      };
      const pops: HTMLElement[] = [];

      // Dragging and throwing the log: a finger (or mouse) picks it up; letting go throws it
      // with the finger's speed, and it flies, bounces and rolls until it lies still.
      const grabs = new Map<number, { index: number; baseLeft: number; baseBottom: number; offX: number; offY: number; samples: { t: number; x: number; y: number }[] }>();
      const listeners: (() => void)[] = [];
      bodies.current.forEach((body, index) => {
        const track = tracks.current[index];
        // Only the log can be picked up; the family is knocked about with it.
        if (!body || !track || index !== logIndex) return;
        const down = (event: PointerEvent) => {
          const walker = walkers[index];
          if (walker.mode === "walk") {
            walker.px = walker.x * Math.max(track.clientWidth, 1);
            walker.y = 0;
          }
          const rect = track.getBoundingClientRect();
          const baseLeft = rect.left - walker.px;
          const baseBottom = rect.bottom + walker.y;
          walker.mode = "held";
          walker.activity = "idle";
          startRound();
          // Can fail for a pointer that is already gone; the log is held all the same.
          try {
            body.setPointerCapture(event.pointerId);
          } catch {}
          grabs.set(event.pointerId, {
            index,
            baseLeft,
            baseBottom,
            offX: event.clientX - (baseLeft + walker.px),
            offY: baseBottom - walker.y - event.clientY,
            samples: [{ t: event.timeStamp, x: event.clientX, y: event.clientY }],
          });
          event.preventDefault();
        };
        const move = (event: PointerEvent) => {
          const grab = grabs.get(event.pointerId);
          if (!grab) return;
          const walker = walkers[grab.index];
          walker.px = Math.min(Math.max(event.clientX - grab.baseLeft - grab.offX, 0), track.clientWidth);
          walker.y = Math.max(grab.baseBottom - event.clientY - grab.offY, 0);
          grab.samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
          while (grab.samples.length > 2 && event.timeStamp - grab.samples[0].t > 100) grab.samples.shift();
          // Dangles a little in the direction it is pulled.
          const first = grab.samples[0];
          const seconds = Math.max((event.timeStamp - first.t) / 1000, 0.016);
          walker.angle = Math.max(-30, Math.min(30, ((event.clientX - first.x) / seconds) * 0.02));
          // The finger's speed, so whoever they are swung into is knocked away.
          walker.vx = (event.clientX - first.x) / seconds;
          walker.vy = (first.y - event.clientY) / seconds;
        };
        const up = (event: PointerEvent) => {
          const grab = grabs.get(event.pointerId);
          if (!grab) return;
          grabs.delete(event.pointerId);
          const walker = walkers[grab.index];
          const first = grab.samples[0];
          const lastSample = grab.samples[grab.samples.length - 1];
          const seconds = (lastSample.t - first.t) / 1000;
          const clamp = (value: number) => Math.max(-MAX_THROW, Math.min(MAX_THROW, value));
          // A finger that stopped before letting go drops them instead.
          const fresh = event.timeStamp - lastSample.t < 80 && seconds > 0.01;
          walker.vx = fresh ? clamp((lastSample.x - first.x) / seconds) : 0;
          walker.vy = fresh ? clamp((first.y - lastSample.y) / seconds) : 0;
          walker.spin = walker.vx * 0.5;
          walker.mode = "fly";
        };
        body.addEventListener("pointerdown", down);
        body.addEventListener("pointermove", move);
        body.addEventListener("pointerup", up);
        body.addEventListener("pointercancel", up);
        listeners.push(() => {
          body.removeEventListener("pointerdown", down);
          body.removeEventListener("pointermove", move);
          body.removeEventListener("pointerup", up);
          body.removeEventListener("pointercancel", up);
        });
      });
      unbind = () => {
        listeners.forEach((remove) => remove());
        pops.forEach((pop) => pop.remove());
        showScore(null);
      };

      // Each member as a ball for collisions: its middle and radius, in px across the meadow
      // and up from its bottom (each walks at its own depth, so that counts too).
      const balls = [
        ...members.map((member, index) => {
          const body = bodies.current[index];
          const scale = sizeOf(member);
          const width = (body?.offsetWidth ?? 40) * scale;
          const height = (body?.offsetHeight ?? 58) * scale;
          return { half: width / 2, middle: height / 2, radius: height * 0.4 };
        }),
        { half: LOG.width / 2, middle: LOG.height / 2, radius: LOG.height / 2 },
      ];
      /** The balls that make up a body, in meadow px: one for a member, three along the log. */
      const circles = (index: number) => {
        const walker = walkers[index];
        const ball = balls[index];
        const x = walker.px + ball.half;
        const y = depthOf(index) + walker.y + ball.middle;
        if (index !== logIndex) return [{ x, y, r: ball.radius }];
        // Turned with the log (CSS turns clockwise; up is positive here).
        const turn = (walker.angle * Math.PI) / 180;
        const along = LOG.width / 2 - ball.radius;
        return [-along, 0, along].map((offset) => ({
          x: x + offset * Math.cos(turn),
          y: y - offset * Math.sin(turn),
          r: ball.radius,
        }));
      };

      /** Members bump into each other when one of them is held or in the air. */
      const collide = () => {
        for (let a = 0; a < walkers.length; a++) {
          for (let b = a + 1; b < walkers.length; b++) {
            const one = walkers[a];
            const two = walkers[b];
            if (one.mode === "walk" && two.mode === "walk") continue;
            const trackA = tracks.current[a];
            const trackB = tracks.current[b];
            if (!trackA || !trackB) continue;
            const width = Math.max(trackA.clientWidth, 1);
            for (const [walker, track] of [[one, trackA], [two, trackB]] as const) {
              if (walker.mode === "walk") walker.px = walker.x * Math.max(track.clientWidth, 1);
            }
            // The deepest overlap between their balls.
            let hit: { dx: number; dy: number; distance: number; reach: number } | null = null;
            for (const ca of circles(a)) {
              for (const cb of circles(b)) {
                const dx = cb.x - ca.x;
                const dy = cb.y - ca.y;
                const distance = Math.hypot(dx, dy);
                const reach = ca.r + cb.r;
                if (distance > 0 && distance < reach && (!hit || reach - distance > hit.reach - hit.distance)) {
                  hit = { dx, dy, distance, reach };
                }
              }
            }
            if (!hit) continue;
            const { dx, dy, distance, reach } = hit;
            // Anyone walking who is hit is knocked off their feet.
            for (const walker of [one, two]) {
              if (walker.mode !== "walk") continue;
              walker.mode = "fly";
              walker.vx = 0;
              walker.vy = 0;
              walker.y = 0;
            }
            const nx = dx / distance;
            const ny = dy / distance;
            // A held member is as heavy as the hand holding them; the log is heavier than a person.
            const lightness = (walker: Walker, index: number) => (walker.mode === "held" ? 0 : index === logIndex ? 0.4 : 1);
            const invA = lightness(one, a);
            const invB = lightness(two, b);
            if (invA + invB === 0) continue;
            // Pushed apart so they no longer overlap.
            const overlap = reach - distance;
            const moveA = (overlap * invA) / (invA + invB);
            const moveB = (overlap * invB) / (invA + invB);
            one.px = Math.min(Math.max(one.px - nx * moveA, 0), width);
            one.y = Math.max(one.y - ny * moveA, 0);
            two.px = Math.min(Math.max(two.px + nx * moveB, 0), width);
            two.y = Math.max(two.y + ny * moveB, 0);
            // And bounce off each other, if they are moving together.
            const closing = (two.vx - one.vx) * nx + (two.vy - one.vy) * ny;
            if (closing >= 0) continue;
            // A swing or throw of the log at a member scores (once per hit, not per frame), if
            // it is a real hit: not the log rolling into them.
            const member = a === logIndex ? b : b === logIndex ? a : -1;
            if (member >= 0 && playing && walkers[logIndex].mode !== "walk" && -closing > MIN_HIT_SPEED) {
              const hit = walkers[member];
              const time = performance.now();
              if (time - hit.hitAt > 250) {
                hit.chain += 1;
                hit.hitAt = time;
                scored(hit.chain, member);
              }
            }
            const impulse = (-(1 + COLLISION_BOUNCE) * closing) / (invA + invB);
            one.vx -= impulse * nx * invA;
            one.vy -= impulse * ny * invA;
            two.vx += impulse * nx * invB;
            two.vy += impulse * ny * invB;
            one.spin -= impulse * nx * invA * 0.3;
            two.spin += impulse * nx * invB * 0.3;
          }
        }
      };

      let last = now;
      const step = (time: number) => {
        // Capped, so a tab coming back from the background doesn't jump.
        const seconds = Math.min((time - last) / 1000, 0.05);
        last = time;
        let lifted = false;
        collide();
        walkers.forEach((walker, index) => {
          const track = tracks.current[index];
          const body = bodies.current[index];
          if (!track || !body) return;
          const width = Math.max(track.clientWidth, 1);

          if (walker.mode === "fly") {
            walker.vy -= GRAVITY * seconds;
            walker.px += walker.vx * seconds;
            walker.y += walker.vy * seconds;
            walker.angle += walker.spin * seconds;
            // The sides of the screen and its top (above the meadow) are walls.
            const ceiling = Math.max(window.innerHeight - 200, 200);
            if (walker.px < 0 || walker.px > width) {
              walker.px = Math.min(Math.max(walker.px, 0), width);
              walker.vx = -walker.vx * WALL_BOUNCE;
              walker.spin = -walker.spin * 0.7;
            }
            if (walker.y > ceiling) {
              walker.y = ceiling;
              walker.vy = -Math.abs(walker.vy) * BOUNCE;
            }
            if (walker.y <= 0) {
              walker.y = 0;
              // Touching the ground ends their run of hits (a moment after a hit, which may be low).
              // And landing ends the round: the points start over.
              if (time - walker.hitAt > 150 && walker.chain > 0) {
                walker.chain = 0;
                if (points > 0) endRound(time);
              }
              if (walker.vy < -180) {
                walker.vy = -walker.vy * BOUNCE;
                walker.vx *= 0.8;
                walker.spin *= 0.5;
              } else {
                // Rolling to a stop on the grass: a member stands up again, the log lies flat.
                walker.vy = 0;
                walker.vx *= Math.exp(-5 * seconds);
                const turn = index === logIndex ? 180 : 360;
                const rest = Math.round(walker.angle / turn) * turn;
                walker.angle = rest + (walker.angle - rest) * Math.exp(-8 * seconds);
                walker.spin = 0;
                if (Math.abs(walker.vx) < 20 && Math.abs(walker.angle - rest) < 3) {
                  walker.mode = "walk";
                  walker.x = walker.px / width;
                  walker.angle = index === logIndex ? rest % 360 : 0;
                  walker.activity = "idle";
                  // The log never sets off by itself (it has no activities to pick from).
                  walker.until = index === logIndex ? Infinity : time + random(1200, 2500);
                }
              }
            }
          }

          if (walker.mode === "walk") {
            if (index !== logIndex && walker.seen !== simulationVersion.current) {
              if (walker.seen !== undefined) {
                walker.activity = "idle";
                walker.until = time;
              }
              walker.seen = simulationVersion.current;
            }
            if (time >= walker.until) {
              const now = simulatedNow(simulationRef.current);
              walker.activity = nextActivity(walker, members[index], now);
              walker.place = placeOf(blockAt(members[index].schedule, now));
              const [min, max] = PACE[walker.activity].duration;
              walker.until = time + random(min, max);
              // Sometimes set off the other way after a pause.
              if (PACE[walker.activity].speed > 0 && Math.random() < 0.4) walker.direction = walker.direction === 1 ? -1 : 1;
            }
            const speed = PACE[walker.activity].speed * walker.speed;
            if (speed > 0) {
              walker.x += (walker.direction * speed * seconds) / width;
              if (walker.x >= 1 || walker.x <= 0) {
                walker.x = Math.min(Math.max(walker.x, 0), 1);
                walker.direction = walker.direction === 1 ? -1 : 1;
              }
            }
            track.style.transform = `translateX(${(walker.x * 100).toFixed(2)}%)`;
            // The log may lie either way round.
            body.style.rotate = index === logIndex ? `${walker.angle}deg` : "";
            body.style.transformOrigin = index === logIndex ? "center" : "";
          } else {
            lifted = true;
            track.style.transform = `translate(${walker.px.toFixed(1)}px, ${(-walker.y).toFixed(1)}px)`;
            body.style.rotate = `${walker.angle.toFixed(1)}deg`;
            // Tumbles around its middle in the air.
            body.style.transformOrigin = "center";
            if (Math.abs(walker.vx) > 30) walker.direction = walker.vx > 0 ? 1 : -1;
          }
          // Written only when changed: each write makes the browser work out the styles again.
          const activity = walker.mode === "walk" ? walker.activity : "idle";
          const direction = walker.direction === 1 ? "right" : "left";
          if (body.dataset.activity !== activity) body.dataset.activity = activity;
          const place = walker.place ?? "";
          if ((body.dataset.place ?? "") !== place) body.dataset.place = place;
          if (body.dataset.direction !== direction) body.dataset.direction = direction;
        });
        // Otherwise a round ends when everyone (and the log) has been still for a while. Out
        // of a round the score is shown a moment longer, then the game is out of sight.
        if (playing) {
          if (lifted) quietSince = time;
          else if (time - quietSince > 1500) {
            if (points > 0) endRound(time);
            else {
              playing = false;
              quietSince = time - 1500;
            }
          }
        } else if (scoreRef.current && !scoreRef.current.hidden && time - quietSince > 3000) {
          showScore(null);
        }
        // In the air they are drawn in front of the page (but behind the phone's menu).
        if (meadowRef.current) meadowRef.current.style.zIndex = lifted ? "5" : "";
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      unbind();
      unbind = () => {};
      bodies.current.forEach((body) => body && (body.dataset.activity = "idle"));
    };

    const update = () => {
      stop();
      if (!motion.matches) start();
    };
    update();
    motion.addEventListener("change", update);
    return () => {
      motion.removeEventListener("change", update);
      stop();
    };
  }, [members]);

  return (
    // z-0, under the page (z-[1] in the layout) but over the body, so a tap can reach the family.
    <>
    {/* The game's score, at the top of the screen while playing and a little after. */}
    <div
      ref={scoreRef}
      hidden
      className="pointer-events-none fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 z-50 -translate-x-1/2 rounded-full bg-night/80 px-4 py-1.5 font-semibold whitespace-nowrap text-stone-900 tabular-nums shadow-lg ring-1 ring-[rgba(255,255,255,0.15)] backdrop-blur-md"
    />
    <div ref={meadowRef} aria-hidden className={`pointer-events-none fixed inset-x-0 z-0 h-24 ${MEADOW_FLOOR}`}>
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
            className="meadow-walker w-fit select-none"
            style={{ transform: `scale(${sizeOf(member)})` }}
          >
            <Character
              name={member.name}
              color={member.color}
              // Their own activities and all their schedule may call for: the figure carries the props.
              activities={[...new Set([...member.activities, ...scheduleActivities(member.schedule)])]}
              looks={member.looks.filter((look) => {
                const when = lookCondition(look);
                return !when || conditions.has(when);
              })}
            />
          </div>
        </div>
      ))}
      <div
        ref={(element) => {
          tracks.current[members.length] = element;
        }}
        className="absolute left-2 w-[calc(100%-96px)] will-change-transform"
        style={{ bottom: LOG.depth, zIndex: 45, transform: `translateX(${LOG.startX * 100}%)` }}
      >

        <div
          ref={(element) => {
            bodies.current[members.length] = element;
          }}
          // Can be picked up, swung and thrown, like the family.
          className="pointer-events-auto w-fit cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <WoodenLog />
        </div>
      </div>
    </div>
    </>
  );
}

/** A short wooden log lying on its side: bark along it, the rings at its cut end. */
function WoodenLog() {
  return (
    <svg width={LOG.width} height={LOG.height} viewBox="0 0 80 24" className="block drop-shadow-sm">
      <rect x="2" y="2" width="72" height="20" rx="9" fill="#6b4226" />
      <path d="M10 7h22M38 6h18M14 13h30M50 12h16M8 18h20M34 18h24" stroke="#4a2c17" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M44 3c-2 3-2 6 1 8" stroke="#8a5a36" strokeWidth="1.2" fill="none" />
      <ellipse cx="72" cy="12" rx="6.5" ry="10" fill="#d9b382" stroke="#6b4226" strokeWidth="1.5" />
      <ellipse cx="72" cy="12" rx="4" ry="6.5" fill="none" stroke="#b48a5a" strokeWidth="1" />
      <ellipse cx="72" cy="12" rx="1.8" ry="3" fill="none" stroke="#b48a5a" strokeWidth="1" />
    </svg>
  );
}
