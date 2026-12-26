"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { simulatedNow, useSky, type SkySimulation } from "@/components/sky";
import { Character } from "@/components/meadow-character";
import { GroundWeather, Leaves, SnowCover } from "@/components/meadow-weather";
import { Minigame } from "@/components/minigames";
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
  const { phase, weather, wind } = useSky();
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
      {weather && (
        <div aria-hidden className={`pointer-events-none fixed inset-x-0 -z-10 h-[84px] overflow-x-clip sm:h-[96px] ${MEADOW_FLOOR}`}>
          <Leaves wind={wind ?? 0} />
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
  /**
   * walk: on their own; held: dragged by a finger; fly: thrown, under gravity; sink: being
   * pulled into the hole; gone: down the hole, in their game.
   */
  mode: "walk" | "held" | "fly" | "sink" | "gone";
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

/** How fast (px/s) the log must meet a member for the hit to count. */
const MIN_HIT_SPEED = 150;
/** Throwing: gravity (px/s²), how much of the speed a bounce keeps, and the fastest throw (px/s). */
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

/**
 * The hole in the middle of the meadow: its size (px), how high its middle is (px above the
 * meadow's bottom edge), how many hits in a row open it, how long it stays open once the
 * member it opened for has landed and stands again (ms), and how long falling in takes (ms).
 */
const HOLE = { width: 120, height: 36, middle: 26, juggles: 5, linger: 7000, sink: 2800 };

/** The wooden log: it lies in front, a little way in from the right. */
const LOG = { width: 80, height: 24, depth: 3, startX: 0.62 };

/**
 * The family on the grass, each at their own pace: walking, turning at the edges,
 * pausing, and now and then doing one of their activities. A wooden log lies on the grass: it
 * can be picked up, swung and thrown, and knocks them flying. A game: hit one member five times
 * before they land and a hole opens in the middle of the meadow; knock them over it and they are
 * pulled in, fall down it and land in their own minigame (minigames.tsx). With reduced motion
 * they stand still.
 */
export function Family({ members }: { members: MeadowMember[] }) {
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<(HTMLDivElement | null)[]>([]);
  const { phase, weather, simulation } = useSky();
  const conditions = new Set<LookCondition>();
  if (weather?.kind === "rain") conditions.add("rain");
  if (weather?.kind === "clear" && (phase === "morning" || phase === "day")) conditions.add("sun");
  if (weather && (weather.kind === "snow" || weather.temperature <= 2)) conditions.add("cold");
  /** Their looks as shown right now: the ones for other weather left out. */
  const shownLooks = (looks: LookId[]) =>
    looks.filter((look) => {
      const when = lookCondition(look);
      return !when || conditions.has(when);
    });
  // The family for the minigames, dressed as on the grass (the same objects until the weather turns).
  const conditionKey = [...conditions].sort().join();
  const players = useMemo(() => {
    const now = new Set(conditionKey.split(",").filter(Boolean));
    return members.map((member) => ({
      ...member,
      looks: member.looks.filter((look) => {
        const when = lookCondition(look);
        return !when || now.has(when);
      }),
    }));
  }, [members, conditionKey]);

  // The pretend time, for the running animation: a new one makes everyone pick what to do afresh.
  const simulationRef = useRef<SkySimulation>({});
  const simulationVersion = useRef(0);
  useEffect(() => {
    simulationRef.current = simulation;
    simulationVersion.current += 1;
  }, [simulation]);

  const meadowRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const holeRef = useRef<HTMLDivElement>(null);
  const lipRef = useRef<HTMLDivElement>(null);
  /** The member (by index) who fell down the hole and is in their game; null on the meadow. */
  const [fallen, setFallen] = useState<number | null>(null);
  /** Set by the animation: the fallen member is thrown back up out of the hole. */
  const climbOutRef = useRef<(index: number) => void>(() => {});
  const leaveGame = useCallback(() => {
    if (fallen !== null) climbOutRef.current(fallen);
    setFallen(null);
  }, [fallen]);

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

      // The game: a short message at the top of the screen, and the hole. Hitting one member
      // HOLE.juggles times before they land opens it for them; knocked over it, they are pulled
      // in. Once they have landed and stand again, it closes after a while.
      let hideAt = Infinity;
      const say = (text: string | null, time: number, hold = 2500) => {
        const pill = messageRef.current;
        if (!pill) return;
        pill.hidden = text === null;
        if (text !== null) pill.textContent = text;
        hideAt = time + hold;
      };
      const hole = {
        /** Who it is open for; -1: closed (or closing). */
        target: -1,
        openedAt: 0,
        /** When it closes on its own (Infinity: not yet), and when it is drawn shut. */
        closeAt: Infinity,
        shutAt: Infinity,
        /** The member being pulled in: when it began, and where their middle was then. */
        sink: null as null | { index: number; start: number; x: number; y: number; angle: number },
      };
      const drawHole = (open: boolean) => {
        for (const element of [holeRef.current, lipRef.current]) element?.toggleAttribute("data-open", open);
      };
      const openHole = (index: number, time: number) => {
        if (hole.target < 0) hole.openedAt = time;
        hole.target = index;
        hole.closeAt = Infinity;
        hole.shutAt = Infinity;
        drawHole(true);
        say(strings.meadow.hole(members[index].name), time, Infinity);
      };
      const closeHole = (time: number, delay = 0) => {
        hole.target = -1;
        hole.closeAt = Infinity;
        hole.shutAt = time + delay;
        say(null, time);
      };
      /** A member was hit by the swung or thrown log, the chain-th time since they last landed. */
      const juggled = (index: number, chain: number, time: number) => {
        if (hole.sink) return;
        if (chain >= HOLE.juggles) {
          if (hole.target !== index) openHole(index, time);
        } else if (hole.target < 0 && chain > 1) {
          say(strings.meadow.inARow(members[index].name, chain), time);
        }
      };
      /** Where the middle of a member is, in meadow px (from the left, and up from the bottom). */
      const TRACK_LEFT = 8;
      const middleOf = (index: number) => {
        const body = bodies.current[index];
        const width = body?.offsetWidth ?? 40;
        const height = body?.offsetHeight ?? 58;
        const walker = walkers[index];
        return { x: TRACK_LEFT + walker.px + width / 2, y: depthOf(index) + walker.y + height / 2, width, height };
      };
      const holeX = () => (meadowRef.current?.clientWidth ?? window.innerWidth) / 2;
      const startSink = (index: number, time: number) => {
        const walker = walkers[index];
        const middle = middleOf(index);
        walker.mode = "sink";
        walker.vx = 0;
        walker.vy = 0;
        hole.sink = { index, start: time, x: middle.x, y: middle.y, angle: walker.angle };
        // Between the back of the hole and its front edge, so they drop in behind the edge.
        const track = tracks.current[index];
        if (track) track.style.zIndex = "2";
        say(null, time);
      };
      /** Each frame of being pulled in: round and round towards the middle, then shrinking down it. */
      const sinkFrame = (time: number) => {
        const sink = hole.sink;
        if (!sink) return;
        const walker = walkers[sink.index];
        const body = bodies.current[sink.index];
        const track = tracks.current[sink.index];
        if (!body || !track) return;
        const middle = middleOf(sink.index);
        const progress = Math.min((time - sink.start) / HOLE.sink, 1);
        const PULL = 0.55;
        const size = sizeOf(members[sink.index]);
        let x: number;
        let y: number;
        let scale: number;
        let fall = 0;
        if (progress < PULL) {
          // Eased towards the hole, circling it twice on the way (flattened: it lies on the ground).
          const t = progress / PULL;
          const ease = t * t * (3 - 2 * t);
          const ring = 28 * Math.sin(Math.PI * ease);
          const whirl = 4 * Math.PI * ease;
          scale = 1 - 0.3 * ease;
          // Feet a little below the hole's middle at the end.
          const rest = HOLE.middle + (middle.height * size * scale) / 2 - 4;
          x = sink.x + (holeX() - sink.x) * ease + ring * Math.cos(whirl);
          y = sink.y + (rest - sink.y) * ease + ring * 0.3 * Math.sin(whirl);
          walker.angle = sink.angle * (1 - ease) + 20 * Math.sin(whirl);
        } else {
          // Then down: shrinking, spinning, into the dark, behind the hole's front edge.
          fall = (progress - PULL) / (1 - PULL);
          fall = fall * fall;
          scale = 0.7 * (1 - fall) + 0.05 * fall;
          x = holeX();
          y = HOLE.middle + (middle.height * size * scale) / 2 - 4 - 16 * fall;
          walker.angle = 540 * fall;
        }
        walker.px = x - TRACK_LEFT - middle.width / 2;
        walker.y = y - depthOf(sink.index) - middle.height / 2;
        body.style.scale = scale.toFixed(3);
        body.style.filter = fall > 0 ? `brightness(${(1 - 0.75 * fall).toFixed(2)})` : "";
        body.style.opacity = progress > 0.88 ? ((1 - progress) / 0.12).toFixed(2) : "";
        if (progress >= 1) {
          walker.mode = "gone";
          track.style.visibility = "hidden";
          hole.sink = null;
          setFallen(sink.index);
        }
      };
      /** Back from the game: thrown up out of the hole, which then closes behind them. */
      climbOutRef.current = (index: number) => {
        const walker = walkers[index];
        const body = bodies.current[index];
        const track = tracks.current[index];
        if (!walker || walker.mode !== "gone" || !body || !track) return;
        const time = performance.now();
        const middle = middleOf(index);
        walker.px = holeX() - TRACK_LEFT - middle.width / 2;
        walker.y = Math.max(HOLE.middle - depthOf(index) - middle.height / 2, 0);
        walker.vx = random(-300, 300);
        walker.vy = random(1300, 1600);
        walker.spin = random(-400, 400);
        walker.angle = 0;
        walker.chain = 0;
        walker.hitAt = time;
        walker.mode = "fly";
        body.style.scale = "";
        body.style.filter = "";
        body.style.opacity = "";
        track.style.visibility = "";
        track.style.zIndex = String(40 - depth(index));
        closeHole(time, 500);
      };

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
          if (hole.target < 0) say(strings.meadow.hint, event.timeStamp);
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
        say(null, 0);
        drawHole(false);
        climbOutRef.current = () => {};
        walkers.forEach((_, index) => {
          const body = bodies.current[index];
          const track = tracks.current[index];
          if (body) body.style.scale = body.style.filter = body.style.opacity = "";
          if (track) track.style.visibility = track.style.zIndex = "";
        });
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
            // Those going down the hole (or gone) are out of reach.
            if ([one.mode, two.mode].some((mode) => mode === "sink" || mode === "gone")) continue;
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
            // A swing or throw of the log at a member counts (once per hit, not per frame), if
            // it is a real hit: not the log rolling into them.
            const member = a === logIndex ? b : b === logIndex ? a : -1;
            if (member >= 0 && walkers[logIndex].mode !== "walk" && -closing > MIN_HIT_SPEED) {
              const hit = walkers[member];
              const time = performance.now();
              if (time - hit.hitAt > 250) {
                hit.chain += 1;
                hit.hitAt = time;
                juggled(member, hit.chain, time);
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
        sinkFrame(time);
        if (hole.target >= 0 && !hole.sink) {
          const target = walkers[hole.target];
          // Standing again after landing: the hole waits a while, then closes.
          if (target.mode === "walk") {
            if (hole.closeAt === Infinity) hole.closeAt = time + HOLE.linger;
            else if (time > hole.closeAt) closeHole(time);
          } else hole.closeAt = Infinity;
          if (target.mode === "fly" && time - hole.openedAt > 600) {
            // Near the hole and low, they are drawn towards it; over it, they are pulled in.
            const middle = middleOf(hole.target);
            const dx = holeX() - middle.x;
            const above = middle.y - HOLE.middle;
            if (Math.abs(dx) < 110 && above < 170) target.vx += Math.sign(dx) * 1600 * seconds * (1 - Math.abs(dx) / 110);
            if (Math.abs(dx) < 40 && above < 100) startSink(hole.target, time);
          }
        }
        if (time > hole.shutAt) {
          hole.shutAt = Infinity;
          drawHole(false);
        }
        if (time > hideAt) say(null, time, Infinity);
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
              if (time - walker.hitAt > 150) walker.chain = 0;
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
            if (walker.mode !== "gone") lifted = true;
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
        // In the air they are drawn in front of the page (but behind the phone's menu).
        // So is the hole, while open.
        const front = lifted || hole.target >= 0;
        if (meadowRef.current) meadowRef.current.style.zIndex = front ? "5" : "";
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
    {/* The game's messages, at the top of the screen for a moment (while the hole is open, until it closes). */}
    <div
      ref={messageRef}
      hidden
      className="pointer-events-none fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 z-50 -translate-x-1/2 rounded-full bg-night/80 px-4 py-1.5 font-semibold whitespace-nowrap text-stone-900 tabular-nums shadow-lg ring-1 ring-[rgba(255,255,255,0.15)] backdrop-blur-md"
    />
    <div ref={meadowRef} aria-hidden className={`pointer-events-none fixed inset-x-0 z-0 h-24 ${MEADOW_FLOOR}`}>
      {/* The hole: its back and its depths behind everyone, its front edge over whoever falls in. */}
      <div ref={holeRef} className="meadow-hole" style={{ bottom: HOLE.middle - HOLE.height / 2, zIndex: 1 }}>
        <HoleBack />
      </div>
      <div ref={lipRef} className="meadow-hole" style={{ bottom: HOLE.middle - HOLE.height / 2, zIndex: 3 }}>
        <HoleLip />
      </div>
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
              looks={shownLooks(member.looks)}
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
    {fallen !== null && players[fallen] && <Minigame member={players[fallen]} family={players} onExit={leaveGame} />}
    </>
  );
}

/** The hole's rim of dug-up earth and the dark inside it: a wall at the back, then nothing. */
function HoleBack() {
  return (
    <svg width={HOLE.width} height={HOLE.height} viewBox="0 0 120 36" className="block overflow-visible">
      <defs>
        <radialGradient id="meadow-hole-deep" cx="50%" cy="65%" r="60%">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.65" stopColor="#080503" />
          <stop offset="1" stopColor="#24160c" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="20" rx="60" ry="16" fill="rgba(0,0,0,0.28)" />
      <ellipse cx="60" cy="18" rx="56" ry="15" fill="#6b4a2e" />
      <ellipse cx="60" cy="17" rx="48" ry="11.5" fill="#3b2516" />
      <ellipse cx="60" cy="20" rx="45" ry="8.5" fill="url(#meadow-hole-deep)" />
      <g fill="#8a6440">
        <circle cx="14" cy="13" r="2" />
        <circle cx="30" cy="5" r="1.6" />
        <circle cx="88" cy="5" r="1.8" />
        <circle cx="106" cy="12" r="2.2" />
        <circle cx="62" cy="3.6" r="1.4" />
      </g>
    </svg>
  );
}

/** The near half of the rim, drawn in front: it hides whoever has dropped below it. */
function HoleLip() {
  return (
    <svg width={HOLE.width} height={HOLE.height} viewBox="0 0 120 36" className="block overflow-visible">
      <path d="M4 18 A56 15 0 0 0 116 18 L108 17 A48 11.5 0 0 1 12 17 Z" fill="#6b4a2e" />
      <path d="M12 17 A48 11.5 0 0 0 108 17" fill="none" stroke="#4a3220" strokeWidth="1.5" />
      <g fill="#8a6440">
        <circle cx="24" cy="27" r="2" />
        <circle cx="50" cy="31" r="1.6" />
        <circle cx="80" cy="30.5" r="2" />
        <circle cx="100" cy="25" r="1.5" />
      </g>
    </svg>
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
