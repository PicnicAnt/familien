"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { MinigameMember, MinigameProps } from "@/components/minigames";
import { HAIR_COLORS, type LookId } from "@/lib/looks";
import { strings } from "@/lib/strings";

/*
 * Erik's minigame: a hedge maze on the meadow. Erik gathers the dandelion seeds along its paths
 * while foxes hunt him; a carrot makes the foxes timid for a while, and then he can chase them
 * back to their den. Three lives; clear the maze to win. Swipe, tap the arrows or use the
 * arrow keys; a turn asked for early is taken at the next opening.
 */

/** # hedge, . seed, o carrot, D the foxes' den (closed to Erik), P where Erik starts. */
const MAZE = [
  "###############",
  "#o.....#.....o#",
  "#.##.#.#.#.##.#",
  "#....#...#....#",
  "##.#.##.##.#.##",
  "#..#.......#..#",
  "#.##.##D##.##.#",
  "#....#DDD#....#",
  "##.#.#####.#.##",
  "#..#...P...#..#",
  "#.##.#.#.#.##.#",
  "#....#.#.#....#",
  "#.##...#...##.#",
  "#o...#...#...o#",
  "#.##.##.##.##.#",
  "#.............#",
  "###############",
];
const WIDTH = MAZE[0].length;
const HEIGHT = MAZE.length;
/** Canvas px per cell (drawn at twice that, for sharp edges). */
const CELL = 24;
/** Where the foxes come out: the den's door, then the path above it. */
const DOOR = { x: 7, y: 6 };
const OUTSIDE = { x: 7, y: 5 };
/** Cells per second. */
const SPEED = { erik: 5, fox: 4.2, timid: 2.6, home: 8 };
const TIMID_MS = 7000;
const POINTS = { seed: 10, carrot: 50, fox: 200 };
const BEST_KEY = "minigame-maze-best";

type Dir = { x: number; y: number };
const NONE: Dir = { x: 0, y: 0 };
const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } } as const;
type DirName = keyof typeof DIRS;

type Mover = { x: number; y: number; dir: Dir };
type Fox = Mover & {
  /** den: waiting inside; leaving: on the way out; roam: in the maze; home: caught, running back. */
  state: "den" | "leaving" | "roam" | "home";
  releaseAt: number;
  home: { x: number; y: number };
  color: string;
};

const wall = (x: number, y: number) => MAZE[y]?.[x] === undefined || MAZE[y][x] === "#";
/** Open to walk in the maze: not a hedge and not the den. */
const open = (x: number, y: number) => !wall(x, y) && MAZE[y][x] !== "D";
const same = (a: Dir, b: Dir) => a.x === b.x && a.y === b.y;
const reverse = (a: Dir, b: Dir) => a.x === -b.x && a.y === -b.y && (a.x !== 0 || a.y !== 0);
const atCentre = (m: Mover) => Number.isInteger(m.x) && Number.isInteger(m.y);

/**
 * Moves along the paths by distance cells. At each cell's middle, choose() may turn; a mover
 * facing a hedge stops there.
 */
function advance(m: Mover, distance: number, choose: (m: Mover) => void) {
  let left = distance;
  for (let guard = 0; left > 1e-9 && guard < 8; guard++) {
    if (atCentre(m)) {
      choose(m);
      if (same(m.dir, NONE) || !open(m.x + m.dir.x, m.y + m.dir.y)) {
        m.dir = NONE;
        return;
      }
    }
    const tx = m.dir.x > 0 ? Math.floor(m.x) + 1 : m.dir.x < 0 ? Math.ceil(m.x) - 1 : m.x;
    const ty = m.dir.y > 0 ? Math.floor(m.y) + 1 : m.dir.y < 0 ? Math.ceil(m.y) - 1 : m.y;
    const gap = Math.abs(tx - m.x) + Math.abs(ty - m.y);
    if (left >= gap) {
      m.x = tx;
      m.y = ty;
      left -= gap;
    } else {
      m.x += m.dir.x * left;
      m.y += m.dir.y * left;
      left = 0;
    }
  }
}

/** Moves straight towards a point (for the den, where there are no paths), true once there. */
function glide(m: Mover, to: { x: number; y: number }, distance: number) {
  // First across, then up or down.
  const axis = m.x !== to.x ? "x" : "y";
  const gap = to[axis] - m[axis];
  const step = Math.sign(gap) * Math.min(Math.abs(gap), distance);
  m[axis] += step;
  m.dir = axis === "x" ? { x: Math.sign(gap), y: 0 } : { x: 0, y: Math.sign(gap) };
  return m.x === to.x && m.y === to.y;
}

type Status = "ready" | "playing" | "caught" | "won" | "over";

export function MazeGame({ member, onExit }: MinigameProps) {
  const t = strings.minigame.maze;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wantRef = useRef<Dir>(NONE);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [status, setStatus] = useState<Status>("ready");
  // Only ever drawn in the browser (the game opens on a tap), so the device's record can be read at once.
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY)) || 0);

  const steer = (name: DirName) => {
    wantRef.current = DIRS[name];
  };

  // Arrow keys (and WASD) on a keyboard.
  useEffect(() => {
    const keys: Record<string, DirName> = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      w: "up", s: "down", a: "left", d: "right",
    };
    const down = (event: KeyboardEvent) => {
      const name = keys[event.key];
      if (!name) return;
      steer(name);
      event.preventDefault();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  // The game itself, started afresh for each round (Spil igen).
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const items = MAZE.map((row) => [...row].map((cell) => (cell === "." ? "seed" : cell === "o" ? "carrot" : null)));
    let itemsLeft = items.flat().filter(Boolean).length;
    const startRow = MAZE.findIndex((row) => row.includes("P"));
    const start = { x: MAZE[startRow].indexOf("P"), y: startRow };
    /** face: the way he last went, which his mouth keeps pointing after he stops. */
    const erik: Mover & { face: Dir } = { x: start.x, y: start.y, dir: NONE, face: DIRS.left };
    const foxHomes = [
      { x: 7, y: 7, color: "#e8722c" },
      { x: 6, y: 7, color: "#d9531e" },
      { x: 8, y: 7, color: "#f0a04b" },
    ];
    const foxes: Fox[] = foxHomes.map((home) => ({ ...home, home, dir: NONE, state: "den", releaseAt: 0 }));
    let points = 0;
    let livesLeft = 3;
    let state: Status = "ready";
    let stateUntil = 0;
    let timidUntil = 0;
    let caughtInARow = 0;
    let now = 0;
    wantRef.current = NONE;

    const setState = (next: Status, ms = 0) => {
      state = next;
      stateUntil = now + ms;
      setStatus(next);
    };
    const resetPositions = () => {
      erik.x = start.x;
      erik.y = start.y;
      erik.dir = NONE;
      wantRef.current = NONE;
      foxes.forEach((fox, index) => {
        fox.x = fox.home.x;
        fox.y = fox.home.y;
        fox.dir = NONE;
        fox.state = "den";
        fox.releaseAt = now + 1500 + index * 3500;
      });
      timidUntil = 0;
    };
    const addPoints = (n: number) => {
      points += n;
      setScore(points);
    };
    const finish = (next: "won" | "over") => {
      setState(next);
      const saved = Number(localStorage.getItem(BEST_KEY)) || 0;
      if (points > saved) {
        localStorage.setItem(BEST_KEY, String(points));
        setBest(points);
      }
    };

    /** Erik: turns as soon as the wished-for way is open, else goes on until a hedge. */
    const chooseErik = (m: Mover) => {
      const want = wantRef.current;
      if (!same(want, NONE) && open(m.x + want.x, m.y + want.y)) m.dir = want;
    };
    /** A fox at a crossing: towards its target (away from Erik when timid), never straight back. */
    const chooseFox = (fox: Fox, index: number) => (m: Mover) => {
      const options = Object.values(DIRS).filter((dir) => open(m.x + dir.x, m.y + dir.y) && !reverse(dir, m.dir));
      if (options.length === 0) {
        m.dir = { x: -m.dir.x, y: -m.dir.y };
        return;
      }
      const timid = now < timidUntil;
      // Each fox has its own way of hunting: straight at Erik, at where he is going, or now and then at random.
      let target = { x: erik.x, y: erik.y };
      if (index === 1) target = { x: erik.x + erik.dir.x * 4, y: erik.y + erik.dir.y * 4 };
      if ((index === 2 && Math.random() < 0.35) || (timid && Math.random() < 0.3)) {
        m.dir = options[Math.floor(Math.random() * options.length)];
        return;
      }
      const distance = (dir: Dir) => (m.x + dir.x - target.x) ** 2 + (m.y + dir.y - target.y) ** 2;
      options.sort((a, b) => (timid ? distance(b) - distance(a) : distance(a) - distance(b)));
      m.dir = options[0];
    };

    const frame = (seconds: number) => {
      if (state === "ready" || state === "caught") {
        if (now >= stateUntil) {
          if (state === "caught") resetPositions();
          setState("playing");
        }
        return;
      }
      if (state !== "playing") return;

      // Turning back is allowed at once, anywhere.
      if (reverse(wantRef.current, erik.dir)) erik.dir = wantRef.current;
      advance(erik, SPEED.erik * seconds, chooseErik);
      if (!same(erik.dir, NONE)) erik.face = erik.dir;
      // Eats what lies in the cell he is mostly in.
      const cx = Math.round(erik.x);
      const cy = Math.round(erik.y);
      const item = items[cy]?.[cx];
      if (item) {
        items[cy][cx] = null;
        itemsLeft -= 1;
        if (item === "seed") addPoints(POINTS.seed);
        else {
          addPoints(POINTS.carrot);
          timidUntil = now + TIMID_MS;
          caughtInARow = 0;
          // They turn tail.
          foxes.forEach((fox) => fox.state === "roam" && (fox.dir = { x: -fox.dir.x, y: -fox.dir.y }));
        }
        if (itemsLeft === 0) return finish("won");
      }

      const timid = now < timidUntil;
      for (const [index, fox] of foxes.entries()) {
        if (fox.state === "den") {
          if (now >= fox.releaseAt) fox.state = "leaving";
          continue;
        }
        if (fox.state === "leaving") {
          const target = fox.x === DOOR.x && fox.y <= DOOR.y ? OUTSIDE : fox.x === DOOR.x ? DOOR : { x: DOOR.x, y: fox.y };
          if (glide(fox, target, SPEED.fox * 0.6 * seconds) && target === OUTSIDE) {
            fox.state = "roam";
            fox.dir = Math.random() < 0.5 ? DIRS.left : DIRS.right;
          }
          continue;
        }
        if (fox.state === "home") {
          // Back to the den the quick way (through the hedges, as a streak), then out again later.
          const dx = fox.home.x - fox.x;
          const dy = fox.home.y - fox.y;
          const length = Math.hypot(dx, dy);
          const step = SPEED.home * seconds;
          if (length <= step) {
            fox.x = fox.home.x;
            fox.y = fox.home.y;
            fox.state = "den";
            fox.releaseAt = now + 2500;
          } else {
            fox.x += (dx / length) * step;
            fox.y += (dy / length) * step;
          }
          continue;
        }
        advance(fox, (timid ? SPEED.timid : SPEED.fox) * seconds, chooseFox(fox, index));
        if (Math.hypot(fox.x - erik.x, fox.y - erik.y) < 0.6) {
          if (timid) {
            caughtInARow += 1;
            addPoints(POINTS.fox * 2 ** (caughtInARow - 1));
            fox.state = "home";
          } else {
            livesLeft -= 1;
            setLives(livesLeft);
            if (livesLeft <= 0) return finish("over");
            setState("caught", 1600);
            return;
          }
        }
      }
    };

    // Drawing, in the meadow's colours: the grass and the hedges are painted once.
    const background = paintGarden();
    const draw = () => {
      const s = CELL;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.drawImage(background, 0, 0);
      context.setTransform(2, 0, 0, 2, 0, 0);
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          const item = items[y][x];
          const cx = x * s + s / 2;
          const cy = y * s + s / 2;
          if (item === "seed") {
            // A dandelion seed: a white puff on a little stalk.
            context.strokeStyle = "rgba(255,255,255,0.55)";
            context.lineWidth = 1;
            context.beginPath();
            context.moveTo(cx, cy + 1);
            context.lineTo(cx, cy + 5);
            context.stroke();
            context.fillStyle = "#fffbea";
            context.beginPath();
            context.arc(cx, cy - 1, 2.6, 0, Math.PI * 2);
            context.fill();
          } else if (item === "carrot") {
            // The carrot emoji, bobbing gently.
            const bob = Math.sin(now / 250) * 1.2;
            context.font = `${Math.round(s * 0.8)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText("🥕", cx, cy + 1 + bob);
          }
        }
      }

      const timid = now < timidUntil;
      const blinking = timid && timidUntil - now < 2000 && Math.floor(now / 200) % 2 === 0;
      for (const fox of foxes) drawFox(context, fox, timid && fox.state !== "home" && fox.state !== "den" ? (blinking ? "blink" : "timid") : fox.state === "home" ? "home" : "hunt", now);
      if (!(state === "caught" && Math.floor(now / 150) % 2 === 0)) drawErik(context, erik, member, now);
    };

    let last = performance.now();
    now = last;
    resetPositions();
    setState("ready", 1500);
    let raf = 0;
    const loop = (time: number) => {
      const seconds = Math.min((time - last) / 1000, 0.05);
      last = time;
      now = time;
      frame(seconds);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [round, member]);

  const again = () => {
    setScore(0);
    setLives(3);
    setRound((n) => n + 1);
  };

  // On a keyboard, Enter starts a new game once this one is won or lost.
  const over = status === "won" || status === "over";
  useEffect(() => {
    if (!over) return;
    const down = (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      // Also stops a focused Spil igen button from starting a second one.
      event.preventDefault();
      setScore(0);
      setLives(3);
      setRound((n) => n + 1);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [over]);

  // Swiping anywhere on the maze: each stroke of about a finger's width turns.
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (event: ReactPointerEvent) => {
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    const from = swipe.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.hypot(dx, dy) < 18) return;
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = () => {
    swipe.current = null;
  };

  const arrow = (name: DirName, label: string, path: string, area: string) => (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        steer(name);
      }}
      // From a keyboard too (Enter or space on a focused arrow).
      onClick={() => steer(name)}
      className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 active:bg-lilac/40"
      style={{ gridArea: area }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  );

  return (
    <div className="mx-auto flex h-full max-w-md flex-col gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onExit} className="rounded-xl bg-lilac px-3 py-2 font-semibold text-night hover:bg-lilac/90">
          {strings.minigame.back}
        </button>
        <h1 className="truncate text-lg font-semibold">{t.title(member.name)}</h1>
      </div>
      <div className="flex items-center justify-between text-sm font-semibold tabular-nums">
        <span>{t.score(score)}</span>
        <span aria-label={t.lives(lives)} className="tracking-widest text-rose-400">
          {"♥".repeat(Math.max(lives, 0))}
          <span className="opacity-25">{"♥".repeat(Math.max(3 - lives, 0))}</span>
        </span>
        <span className="text-stone-600">{t.best(best)}</span>
      </div>

      <div
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <canvas
          ref={canvasRef}
          width={WIDTH * CELL * 2}
          height={HEIGHT * CELL * 2}
          aria-label={t.maze}
          className="max-h-full max-w-full rounded-lg shadow-lg"
          style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        />
        {status !== "playing" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto rounded-2xl bg-night/85 px-5 py-4 text-center shadow-xl ring-1 ring-white/15 backdrop-blur">
              {status === "ready" && <p className="text-xl font-semibold">{t.ready}</p>}
              {status === "caught" && <p className="text-lg font-semibold">{t.caught}</p>}
              {(status === "won" || status === "over") && (
                <div className="space-y-3">
                  <p className="text-xl font-semibold">{status === "won" ? t.won : t.over}</p>
                  <p className="text-stone-600">{t.score(score)}</p>
                  <button type="button" onClick={again} className="rounded-xl bg-lilac px-4 py-2 font-semibold text-night hover:bg-lilac/90">
                    {t.again}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-stone-600">{t.help}</p>
      <div className="mx-auto grid gap-1" style={{ gridTemplateAreas: '". up ." "left . right" ". down ."' }}>
        {arrow("up", t.up, "M6 15l6-6 6 6", "up")}
        {arrow("left", t.left, "M15 6l-6 6 6 6", "left")}
        {arrow("right", t.right, "M9 6l6 6-6 6", "right")}
        {arrow("down", t.down, "M6 9l6 6 6-6", "down")}
      </div>
    </div>
  );
}

/** The same "random" every time for a cell: hedges look grown, yet never change between frames. */
function seeded(x: number, y: number) {
  let state = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
}

/**
 * The garden under the game, painted once at twice the size: grass paths with a little light and
 * shade, the den's bare earth, and the hedges as one grown-together hedge. Neighbouring hedge
 * cells are joined, so each run of hedge is one dark green shape with rounded ends and a faint leafy texture.
 */
function paintGarden() {
  const s = CELL;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * s * 2;
  canvas.height = HEIGHT * s * 2;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.scale(2, 2);
  const hedge = (x: number, y: number) => x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || MAZE[y][x] === "#";

  // Grass, with soft patches of lighter and darker green.
  context.fillStyle = "#467d50";
  context.fillRect(0, 0, WIDTH * s, HEIGHT * s);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (hedge(x, y)) continue;
      const random = seeded(x, y);
      if (MAZE[y][x] === "D") continue;
      for (let i = 0; i < 3; i++) {
        context.fillStyle = random() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
        context.beginPath();
        context.ellipse(x * s + random() * s, y * s + random() * s, 4 + random() * 6, 3 + random() * 4, random() * Math.PI, 0, Math.PI * 2);
        context.fill();
      }
      // A few blades of grass.
      context.strokeStyle = "rgba(120,190,110,0.35)";
      context.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        const bx = x * s + 3 + random() * (s - 6);
        const by = y * s + 5 + random() * (s - 8);
        context.beginPath();
        context.moveTo(bx, by);
        context.lineTo(bx - 1.5 + random() * 3, by - 3 - random() * 2);
        context.stroke();
      }
    }
  }

  paintDen(context);

  // The hedge's outline: a rounded block per cell, joined to each hedge neighbour. Inset from the
  // paths, but flush with the edge of the garden.
  const inset = 2.5;
  const shape = new Path2D();
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!hedge(x, y)) continue;
      const left = hedge(x - 1, y) ? 0 : inset;
      const right = hedge(x + 1, y) ? 0 : inset;
      const top = hedge(x, y - 1) ? 0 : inset;
      const bottom = hedge(x, y + 1) ? 0 : inset;
      shape.roundRect(x * s + left, y * s + top, s - left - right, s - top - bottom, 7);
      // Square where it meets a neighbour, so the joins don't pinch.
      if (!left) shape.rect(x * s, y * s + top, s / 2, s - top - bottom);
      if (!right) shape.rect(x * s + s / 2, y * s + top, s / 2, s - top - bottom);
      if (!top) shape.rect(x * s + left, y * s, s - left - right, s / 2);
      if (!bottom) shape.rect(x * s + left, y * s + s / 2, s - left - right, s / 2);
    }
  }

  // Its shadow on the grass, then the hedge itself.
  context.save();
  context.translate(1, 2.5);
  context.fillStyle = "rgba(10,30,20,0.45)";
  context.fill(shape);
  context.restore();
  // The hedge itself: one dark green, with a faint texture of leaves just a shade lighter or
  // darker, so it reads as a hedge without drawing the eye.
  context.fillStyle = "#1f4a30";
  context.fill(shape);
  context.save();
  context.clip(shape);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!hedge(x, y)) continue;
      const random = seeded(x + 101, y + 57);
      for (let i = 0; i < 9; i++) {
        context.fillStyle = random() < 0.5 ? "rgba(140,200,140,0.07)" : "rgba(0,20,10,0.14)";
        context.beginPath();
        context.ellipse(x * s - 2 + random() * (s + 4), y * s - 2 + random() * (s + 4), 2.5 + random() * 2.5, 2 + random() * 2, random() * Math.PI, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  context.restore();
  return canvas;
}

/**
 * The foxes' den in the middle: plain earth. Towards a hedge it reaches a few px into the hedge's
 * cell, under the gap the hedge leaves at its edge, so the hedge (painted over it afterwards) sits
 * right on the earth with no grass between them. Towards the path it fades softly into the grass.
 */
function paintDen(context: CanvasRenderingContext2D) {
  const s = CELL;
  const under = 5;
  context.fillStyle = "#6d4a2e";
  MAZE.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell !== "D") return;
      const reach = (dx: number, dy: number) => (wall(x + dx, y + dy) ? under : 0);
      const left = reach(-1, 0);
      const top = reach(0, -1);
      context.fillRect(x * s - left, y * s - top, s + left + reach(1, 0), s + top + reach(0, 1));
    }),
  );
  // The opening: a short blend from grass to earth across the edge, as wide as the earth reaches
  // under the hedge on either side, so no solid brown shows in the hedge's rounded corners there.
  MAZE.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell !== "D" || wall(x, y - 1) || MAZE[y - 1]?.[x] === "D") return;
      const fade = context.createLinearGradient(0, y * s - 5, 0, y * s + 7);
      fade.addColorStop(0, "#467d50");
      fade.addColorStop(1, "#6d4a2e");
      context.fillStyle = fade;
      const left = wall(x - 1, y) ? under : 0;
      const right = wall(x + 1, y) ? under : 0;
      context.fillRect(x * s - left, y * s - 5, s + left + right, 12);
    }),
  );
}

/** The member's colour mixed with white, as the meadow's figures get their skin (meadow-character.tsx). */
function skinOf(color: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "#fde3cf";
  const channel = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.3 + 255 * 0.7);
  return `rgb(${channel(0)}, ${channel(2)}, ${channel(4)})`;
}

/**
 * Erik's head, as on the meadow (skin, hair, beard, glasses, rosy cheeks), with a wedge of a mouth
 * cut out of it towards the way he goes. It opens and shuts as he walks, and stays a little open
 * when he stands still.
 */
function drawErik(context: CanvasRenderingContext2D, erik: Mover & { face: Dir }, member: MinigameMember, now: number) {
  const s = CELL;
  const r = s * 0.44;
  const cx = erik.x * s + s / 2;
  const moving = !same(erik.dir, NONE);
  const cy = erik.y * s + s / 2 + (moving ? Math.sin(now / 70) * 0.6 : 0);
  const looks: LookId[] = member.looks ?? [];
  const wears = (look: LookId) => looks.includes(look);
  const hair = looks.map((look) => HAIR_COLORS[look]).find(Boolean);
  // The head is drawn from the meadow figure's own shapes: a circle of radius 11 at (20, 13).
  const k = r / 11;
  const at = (x: number, y: number): [number, number] => [cx + (x - 20) * k, cy + (y - 13) * k];
  const path = (commands: [string, ...number[]][]) => {
    context.beginPath();
    for (const [command, ...n] of commands) {
      const points = [];
      for (let i = 0; i < n.length; i += 2) points.push(...at(n[i], n[i + 1]));
      if (command === "M") context.moveTo(points[0], points[1]);
      else if (command === "L") context.lineTo(points[0], points[1]);
      else context.quadraticCurveTo(points[0], points[1], points[2], points[3]);
    }
    context.closePath();
  };

  // The shadow on the grass.
  context.fillStyle = "rgba(0,0,0,0.25)";
  context.beginPath();
  context.ellipse(cx, erik.y * s + s * 0.9, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
  context.fill();

  // The mouth: a wedge cut out towards where he is going, opening and shutting as he walks.
  const towards = Math.atan2(erik.face.y, erik.face.x);
  const open = moving ? 0.06 + 0.62 * Math.abs(Math.sin(now / 95)) : 0.22;
  context.save();
  context.beginPath();
  context.moveTo(cx, cy);
  context.arc(cx, cy, r * 1.3, towards + open, towards - open + Math.PI * 2);
  context.closePath();
  context.clip();

  if (wears("long")) {
    context.fillStyle = hair ?? HAIR_COLORS.brown ?? "#7a4a2a";
    context.beginPath();
    context.arc(cx, cy + r * 0.08, r * 1.12, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = skinOf(member.color);
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.fill();
  if (hair) {
    context.fillStyle = hair;
    path([["M", 9, 12], ["Q", 9, 1, 20, 1.5], ["Q", 31, 1, 31, 12], ["Q", 26, 6, 20, 7], ["Q", 14, 6, 9, 12]]);
    context.fill();
  }
  if (wears("beard")) {
    context.fillStyle = hair ?? HAIR_COLORS.brown ?? "#7a4a2a";
    path([["M", 10, 14], ["Q", 11, 25, 20, 25], ["Q", 29, 25, 30, 14], ["Q", 27, 19.5, 20, 19.5], ["Q", 13, 19.5, 10, 14]]);
    context.fill();
  }
  // Cheeks and eyes. Going sideways, the eyes sit higher, clear of the mouth.
  const sideways = erik.face.x !== 0;
  const eyeY = sideways ? 10 : 12;
  const glance = { x: erik.face.x * 0.8, y: erik.face.y * 0.8 };
  context.fillStyle = "rgba(255,154,168,0.55)";
  for (const x of [13.5, 26.5]) {
    context.beginPath();
    context.arc(...at(x, 15.5), 1.6 * k, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = "#1f2937";
  for (const x of [16.5, 23.5]) {
    context.beginPath();
    context.arc(...at(x + glance.x, eyeY + glance.y), 1.6 * k, 0, Math.PI * 2);
    context.fill();
  }
  if (wears("sunglasses")) {
    for (const x of [13, 20.5]) {
      context.beginPath();
      context.roundRect(...at(x, eyeY - 2), 6.5 * k, 4.2 * k, 2 * k);
      context.fill();
    }
  } else if (wears("glasses")) {
    context.strokeStyle = "#1f2937";
    context.lineWidth = k;
    context.fillStyle = "rgba(255,255,255,0.25)";
    for (const x of [16.5, 23.5]) {
      context.beginPath();
      context.arc(...at(x, eyeY), 3 * k, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
  }
  context.restore();

  // A dark line along the lips, so the mouth reads clearly against the grass.
  context.strokeStyle = "rgba(90,30,40,0.6)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(cx + Math.cos(towards + open) * r, cy + Math.sin(towards + open) * r);
  context.lineTo(cx, cy);
  context.lineTo(cx + Math.cos(towards - open) * r, cy + Math.sin(towards - open) * r);
  context.stroke();
}

/** A fox: pointed ears, a white muzzle, a bushy tail; timid ones go pale blue, caught ones are only a streak. */
function drawFox(context: CanvasRenderingContext2D, fox: Fox, look: "hunt" | "timid" | "blink" | "home", now: number) {
  const s = CELL;
  const cx = fox.x * s + s / 2;
  const cy = fox.y * s + s / 2;
  if (look === "home") {
    context.fillStyle = "rgba(255,255,255,0.5)";
    context.beginPath();
    context.arc(cx - 3, cy, 2, 0, Math.PI * 2);
    context.arc(cx + 3, cy, 2, 0, Math.PI * 2);
    context.fill();
    return;
  }
  const body = look === "hunt" ? fox.color : look === "timid" ? "#8fb3d9" : "#f1f5f9";
  const wag = Math.sin(now / 120 + fox.home.x) * 0.35;
  const facing = fox.dir.x !== 0 ? fox.dir.x : 1;
  // Tail.
  context.fillStyle = body;
  context.beginPath();
  context.ellipse(cx - facing * s * 0.34, cy + s * 0.12, s * 0.2, s * 0.1, wag * facing, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#fff7ed";
  context.beginPath();
  context.arc(cx - facing * s * 0.5, cy + s * 0.12 + wag * 2, s * 0.06, 0, Math.PI * 2);
  context.fill();
  // Head and ears.
  context.fillStyle = body;
  context.beginPath();
  context.moveTo(cx - s * 0.32, cy - s * 0.05);
  context.lineTo(cx - s * 0.26, cy - s * 0.42);
  context.lineTo(cx - s * 0.06, cy - s * 0.2);
  context.lineTo(cx + s * 0.06, cy - s * 0.2);
  context.lineTo(cx + s * 0.26, cy - s * 0.42);
  context.lineTo(cx + s * 0.32, cy - s * 0.05);
  context.quadraticCurveTo(cx + s * 0.3, cy + s * 0.3, cx, cy + s * 0.34);
  context.quadraticCurveTo(cx - s * 0.3, cy + s * 0.3, cx - s * 0.32, cy - s * 0.05);
  context.fill();
  // Muzzle, nose and eyes.
  context.fillStyle = "#fff7ed";
  context.beginPath();
  context.moveTo(cx - s * 0.18, cy + s * 0.08);
  context.quadraticCurveTo(cx, cy + s * 0.02, cx + s * 0.18, cy + s * 0.08);
  context.quadraticCurveTo(cx + s * 0.1, cy + s * 0.33, cx, cy + s * 0.34);
  context.quadraticCurveTo(cx - s * 0.1, cy + s * 0.33, cx - s * 0.18, cy + s * 0.08);
  context.fill();
  context.fillStyle = "#1f2937";
  context.beginPath();
  context.arc(cx, cy + s * 0.29, 1.6, 0, Math.PI * 2);
  context.fill();
  if (look === "hunt") {
    for (const side of [-1, 1]) {
      context.beginPath();
      context.ellipse(cx + side * s * 0.12 + fox.dir.x * 1.2, cy - s * 0.02 + fox.dir.y * 1.2, 1.6, 2.2, 0, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    // Timid: worried little eyes.
    context.strokeStyle = "#1f2937";
    context.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      context.beginPath();
      context.arc(cx + side * s * 0.12, cy, 1.8, Math.PI * 1.1, Math.PI * 1.9);
      context.stroke();
    }
  }
}
