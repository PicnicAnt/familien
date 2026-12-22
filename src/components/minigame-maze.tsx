"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Character } from "@/components/meadow-character";
import type { MinigameMember, MinigameProps } from "@/components/minigames";
import { strings } from "@/lib/strings";

/*
 * Erik's minigame: a hedge maze on the meadow. Erik gathers the little sweets along its paths
 * while the rest of the family comes after him; a carrot makes them timid for a while, and then he can chase them
 * back to their den. Three lives; clear the maze to win. Swipe, tap the arrows or use the
 * arrow keys; a turn asked for early is taken at the next opening.
 */

/** # hedge, . sweet, o carrot, D the chasers' den (closed to Erik), P where Erik starts. */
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
/** Where the chasers come out: the den's door, then the path above it. */
const DOOR = { x: 7, y: 6 };
const OUTSIDE = { x: 7, y: 5 };
/** Cells per second. */
const SPEED = { erik: 5, chaser: 4.2, timid: 2.6, home: 8 };
const TIMID_MS = 7000;
const POINTS = { sweet: 10, carrot: 50, chaser: 200 };
/** The colour of the sweets' wrappers, the same for all. */
const SWEET = "#f472b6";
const BEST_KEY = "minigame-maze-best";

type Dir = { x: number; y: number };
const NONE: Dir = { x: 0, y: 0 };
const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } } as const;
type DirName = keyof typeof DIRS;

type Mover = { x: number; y: number; dir: Dir };
type Chaser = Mover & {
  /** den: waiting inside; leaving: on the way out; roam: in the maze; home: caught, running back. */
  state: "den" | "leaving" | "roam" | "home";
  releaseAt: number;
  home: { x: number; y: number };
  /** Which of the family it is. */
  who: MinigameMember;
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

export function MazeGame({ member, family, onExit }: MinigameProps) {
  const t = strings.minigame.maze;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wantRef = useRef<Dir>(NONE);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [status, setStatus] = useState<Status>("ready");
  // Everyone's head, cut from their figure on the meadow (hidden below), as images to draw.
  const figuresRef = useRef<HTMLDivElement>(null);
  const headsRef = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    const heads = headsRef.current;
    heads.clear();
    for (const figure of figuresRef.current?.querySelectorAll<HTMLElement>("[data-member]") ?? []) {
      const svg = figure.querySelector("svg");
      const id = figure.dataset.member;
      if (!svg || !id) continue;
      const image = new Image();
      image.onload = () => heads.set(id, image);
      image.src = headImage(svg);
    }
  }, [family]);
  /** Who caught Erik last, for the message. */
  const [caughtBy, setCaughtBy] = useState("");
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

    const items = MAZE.map((row) => [...row].map((cell) => (cell === "." ? "sweet" : cell === "o" ? "carrot" : null)));
    let itemsLeft = items.flat().filter(Boolean).length;
    const startRow = MAZE.findIndex((row) => row.includes("P"));
    const start = { x: MAZE[startRow].indexOf("P"), y: startRow };
    /** face: the way he last went, which his mouth keeps pointing after he stops. */
    const erik: Mover & { face: Dir } = { x: start.x, y: start.y, dir: NONE, face: DIRS.left };
    // The rest of the family (up to four) wait in the den: three side by side, one in its door.
    const chaserHomes = [
      { x: 7, y: 7 },
      { x: 6, y: 7 },
      { x: 8, y: 7 },
      { x: 7, y: 6 },
    ];
    const others = family.filter((one) => one.id !== member.id).slice(0, chaserHomes.length);
    const chasers: Chaser[] = others.map((who, index) => {
      const home = chaserHomes[index];
      return { ...home, home, who, dir: NONE, state: "den", releaseAt: 0 };
    });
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
      chasers.forEach((chaser, index) => {
        chaser.x = chaser.home.x;
        chaser.y = chaser.home.y;
        chaser.dir = NONE;
        chaser.state = "den";
        chaser.releaseAt = now + 1500 + index * 3500;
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
    /** A chaser at a crossing: towards its target (away from Erik when timid), never straight back. */
    const chooseChaser = (chaser: Chaser, index: number) => (m: Mover) => {
      const options = Object.values(DIRS).filter((dir) => open(m.x + dir.x, m.y + dir.y) && !reverse(dir, m.dir));
      if (options.length === 0) {
        m.dir = { x: -m.dir.x, y: -m.dir.y };
        return;
      }
      const timid = now < timidUntil;
      // Each chaser has its own way of hunting: straight at Erik, at where he is going, or now and then at random.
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
        if (item === "sweet") addPoints(POINTS.sweet);
        else {
          addPoints(POINTS.carrot);
          timidUntil = now + TIMID_MS;
          caughtInARow = 0;
          // They turn tail.
          chasers.forEach((chaser) => chaser.state === "roam" && (chaser.dir = { x: -chaser.dir.x, y: -chaser.dir.y }));
        }
        if (itemsLeft === 0) return finish("won");
      }

      const timid = now < timidUntil;
      for (const [index, chaser] of chasers.entries()) {
        if (chaser.state === "den") {
          if (now >= chaser.releaseAt) chaser.state = "leaving";
          continue;
        }
        if (chaser.state === "leaving") {
          const target = chaser.x === DOOR.x && chaser.y <= DOOR.y ? OUTSIDE : chaser.x === DOOR.x ? DOOR : { x: DOOR.x, y: chaser.y };
          if (glide(chaser, target, SPEED.chaser * 0.6 * seconds) && target === OUTSIDE) {
            chaser.state = "roam";
            chaser.dir = Math.random() < 0.5 ? DIRS.left : DIRS.right;
          }
          continue;
        }
        if (chaser.state === "home") {
          // Back to the den the quick way (through the hedges, as a streak), then out again later.
          const dx = chaser.home.x - chaser.x;
          const dy = chaser.home.y - chaser.y;
          const length = Math.hypot(dx, dy);
          const step = SPEED.home * seconds;
          if (length <= step) {
            chaser.x = chaser.home.x;
            chaser.y = chaser.home.y;
            chaser.state = "den";
            chaser.releaseAt = now + 2500;
          } else {
            chaser.x += (dx / length) * step;
            chaser.y += (dy / length) * step;
          }
          continue;
        }
        advance(chaser, (timid ? SPEED.timid : SPEED.chaser) * seconds, chooseChaser(chaser, index));
        if (Math.hypot(chaser.x - erik.x, chaser.y - erik.y) < 0.6) {
          if (timid) {
            caughtInARow += 1;
            addPoints(POINTS.chaser * 2 ** (caughtInARow - 1));
            chaser.state = "home";
          } else {
            livesLeft -= 1;
            setLives(livesLeft);
            setCaughtBy(chaser.who.name);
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
          if (item === "sweet") drawSweet(context, x, y);
          else if (item === "carrot") {
            // The carrot emoji, bobbing gently.
            const bob = Math.sin(now / 250) * 1.2;
            context.font = `${Math.round(s * 0.8)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            // Solid: an emoji is drawn with the fill colour's opacity, and the last one may be see-through.
            context.fillStyle = "#000";
            context.fillText("🥕", cx, cy + 1 + bob);
          }
        }
      }

      const timid = now < timidUntil;
      const blinking = timid && timidUntil - now < 2000 && Math.floor(now / 200) % 2 === 0;
      for (const chaser of chasers) drawChaser(context, headsRef.current.get(chaser.who.id), chaser, timid && chaser.state !== "home" && chaser.state !== "den" ? (blinking ? "blink" : "timid") : chaser.state === "home" ? "home" : "hunt", now);
      if (!(state === "caught" && Math.floor(now / 150) % 2 === 0)) drawErik(context, erik, member, now, headsRef.current.get(member.id));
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
  }, [round, member, family]);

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

  // A joystick under the thumb: put it down anywhere on the game (not on a button) and drag out
  // from that point; Erik goes the way it points for as long as it is held, so turning is only a
  // matter of moving the thumb, no new swipe. A ring and a knob show it.
  const STICK = { dead: 12, reach: 38 };
  const stickRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickRef.current || (event.target as HTMLElement).closest("button")) return;
    const box = event.currentTarget.getBoundingClientRect();
    stickRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setStick({ x: event.clientX - box.left, y: event.clientY - box.top, dx: 0, dy: 0 });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    const from = stickRef.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    const length = Math.hypot(dx, dy);
    const scale = length > STICK.reach ? STICK.reach / length : 1;
    setStick((at) => at && { ...at, dx: dx * scale, dy: dy * scale });
    if (length < STICK.dead) return;
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    if (stickRef.current?.id !== event.pointerId) return;
    stickRef.current = null;
    setStick(null);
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
    <div
      className="relative mx-auto flex h-full max-w-md touch-none flex-col gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {stick && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-10 rounded-full bg-white/10 ring-2 ring-white/30"
          style={{ left: stick.x - STICK.reach - 10, top: stick.y - STICK.reach - 10, width: (STICK.reach + 10) * 2, height: (STICK.reach + 10) * 2 }}
        >
          <div
            className="absolute rounded-full bg-lilac/80 shadow-lg"
            style={{ width: 36, height: 36, left: STICK.reach + 10 - 18 + stick.dx, top: STICK.reach + 10 - 18 + stick.dy }}
          />
        </div>
      )}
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

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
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
              {status === "caught" && <p className="text-lg font-semibold">{t.caught(caughtBy)}</p>}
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
      {/* Everyone's figure as on the meadow, never shown: their heads are cut out for the game. */}
      <div ref={figuresRef} hidden aria-hidden>
        {family.map((one) => (
          <div key={one.id} data-member={one.id}>
            <Character name={one.name} color={one.color} activities={[]} looks={(one.looks ?? []).filter((look) => look !== "umbrella")} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A little wrapped sweet: a round middle with the wrapper twisted at both ends, a little shine. */
function drawSweet(context: CanvasRenderingContext2D, x: number, y: number) {
  const s = CELL;
  const cx = x * s + s / 2;
  const cy = y * s + s / 2;
  const random = seeded(x + 7, y + 313);
  // Tilted a little, each its own way.
  const tilt = (random() - 0.5) * 0.9;
  context.save();
  context.translate(cx, cy);
  context.rotate(tilt);
  context.fillStyle = SWEET;
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(side * 2.5, 0);
    context.lineTo(side * 6, -2.6);
    context.lineTo(side * 6, 2.6);
    context.closePath();
    context.fill();
  }
  context.beginPath();
  context.ellipse(0, 0, 3.4, 2.8, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "rgba(255,255,255,0.6)";
  context.beginPath();
  context.ellipse(-1, -1.1, 1.3, 0.7, -0.4, 0, Math.PI * 2);
  context.fill();
  context.restore();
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
 * The chasers' den in the middle: earth with a faint texture. Towards a hedge it reaches a few px into the hedge's
 * cell, under the gap the hedge leaves at its edge, so the hedge (painted over it afterwards) sits
 * right on the earth with no grass between them. Towards the path it fades softly into the grass.
 */
function paintDen(context: CanvasRenderingContext2D) {
  const s = CELL;
  const under = 5;
  const earth = new Path2D();
  MAZE.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell !== "D") return;
      const reach = (dx: number, dy: number) => (wall(x + dx, y + dy) ? under : 0);
      const left = reach(-1, 0);
      const top = reach(0, -1);
      earth.rect(x * s - left, y * s - top, s + left + reach(1, 0), s + top + reach(0, 1));
    }),
  );
  context.fillStyle = "#6d4a2e";
  context.fill(earth);
  // A faint texture of lumps, a shade lighter or darker, as on the hedge.
  context.save();
  context.clip(earth);
  MAZE.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell !== "D") return;
      const random = seeded(x + 211, y + 89);
      for (let i = 0; i < 12; i++) {
        context.fillStyle = random() < 0.5 ? "rgba(230,190,140,0.08)" : "rgba(30,15,5,0.14)";
        context.beginPath();
        context.ellipse(x * s - 3 + random() * (s + 6), y * s - 3 + random() * (s + 6), 1.5 + random() * 2.5, 1 + random() * 1.8, random() * Math.PI, 0, Math.PI * 2);
        context.fill();
      }
    }),
  );
  context.restore();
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
 * The part of a meadow figure that is its head, in the figure's own units: its head is a circle of
 * radius 11 at (20, 13), and hats, a bow or a beard reach beyond it.
 */
const HEAD_VIEW = { x: 3, y: -9, size: 34 };

/**
 * A meadow figure's head as an image: the figure's SVG without its body, shadow and props, cut
 * down to the head. So the game shows everyone with just what they wear on the meadow.
 */
function headImage(svg: SVGSVGElement) {
  const head = svg.cloneNode(true) as SVGSVGElement;
  head.querySelectorAll(".meadow-shadow, .meadow-leg, .meadow-arm, .meadow-prop, .meadow-eye-closed, text, rect[y='24']").forEach((part) => part.remove());
  head.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  head.setAttribute("viewBox", `${HEAD_VIEW.x} ${HEAD_VIEW.y} ${HEAD_VIEW.size} ${HEAD_VIEW.size}`);
  // Drawn at about four times the size it is shown at, so it stays sharp.
  head.setAttribute("width", "136");
  head.setAttribute("height", "136");
  head.removeAttribute("class");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(head))}`;
}

type HeadLook = {
  /** Where the face looks (and the mouth points). */
  face: Dir;
  /** Erik's wedge mouth: how far open (radians each side); null for none. */
  mouth: number | null;
  /** keen: chasing; worried: scared off by a carrot. */
  mood?: "keen" | "worried";
  /** A tint over the face (pale blue when scared). */
  tint?: string;
};

/**
 * A family member's head, the very one from their figure on the meadow (hair, beard, glasses,
 * hat …). Erik's has a wedge of a mouth cut out towards where he goes; the others get brows that
 * show whether they are chasing or scared. Until the image is ready, a plain face in their colour.
 */
function drawHead(context: CanvasRenderingContext2D, cx: number, cy: number, who: MinigameMember, look: HeadLook, image: HTMLImageElement | undefined) {
  const r = CELL * 0.44;
  // Figure units to the canvas: the head's middle (20, 13) at (cx, cy), radius 11 to r.
  const k = r / 11;
  const at = (x: number, y: number): [number, number] => [cx + (x - 20) * k, cy + (y - 13) * k];

  // The shadow on the grass.
  context.fillStyle = "rgba(0,0,0,0.25)";
  context.beginPath();
  context.ellipse(cx, cy + r * 0.95, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
  context.fill();

  // Sideways, the mouth points a little down, below the eyes.
  const towards = Math.atan2(look.face.y, look.face.x) + 0.35 * look.face.x;
  context.save();
  if (look.mouth !== null) {
    // The wedge: everything but it is drawn.
    context.beginPath();
    context.moveTo(cx, cy);
    context.arc(cx, cy, r * 2, towards + look.mouth, towards - look.mouth + Math.PI * 2);
    context.closePath();
    context.clip();
  }
  if (image) {
    context.drawImage(image, ...at(HEAD_VIEW.x, HEAD_VIEW.y), HEAD_VIEW.size * k, HEAD_VIEW.size * k);
  } else {
    context.fillStyle = skinOf(who.color);
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }
  if (look.mood) {
    // Brows over the figure's own eyes: down towards the middle when chasing, up when worried.
    context.strokeStyle = "#1f2937";
    context.lineWidth = 1.3 * k;
    context.lineCap = "round";
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(...at(20 + side * 6, look.mood === "keen" ? 7.6 : 9.2));
      context.lineTo(...at(20 + side * 1.6, look.mood === "keen" ? 9.2 : 7.6));
      context.stroke();
    }
  }
  if (look.tint) {
    context.fillStyle = look.tint;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  if (look.mouth !== null) {
    // A dark line along the lips, so the mouth reads clearly against the grass.
    context.strokeStyle = "rgba(90,30,40,0.6)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(cx + Math.cos(towards + look.mouth) * r, cy + Math.sin(towards + look.mouth) * r);
    context.lineTo(cx, cy);
    context.lineTo(cx + Math.cos(towards - look.mouth) * r, cy + Math.sin(towards - look.mouth) * r);
    context.stroke();
  }
}

/** Erik: his head with a wedge mouth, opening and shutting as he walks, a little open when he stands. */
function drawErik(context: CanvasRenderingContext2D, erik: Mover & { face: Dir }, member: MinigameMember, now: number, image: HTMLImageElement | undefined) {
  const s = CELL;
  const moving = !same(erik.dir, NONE);
  const bob = moving ? Math.sin(now / 70) * 0.6 : 0;
  const mouth = moving ? 0.06 + 0.55 * Math.abs(Math.sin(now / 95)) : 0.22;
  drawHead(context, erik.x * s + s / 2, erik.y * s + s / 2 + bob, member, { face: erik.face, mouth }, image);
}

/**
 * One of the family coming after Erik: their head, keen while chasing. Scared by a carrot they turn pale blue and worried (blinking white near the end);
 * caught, only their eyes hurry home.
 */
function drawChaser(context: CanvasRenderingContext2D, image: HTMLImageElement | undefined, chaser: Chaser, look: "hunt" | "timid" | "blink" | "home", now: number) {
  const s = CELL;
  const cx = chaser.x * s + s / 2;
  const cy = chaser.y * s + s / 2;
  if (look === "home") {
    context.fillStyle = "rgba(255,255,255,0.7)";
    context.beginPath();
    context.arc(cx - 2.5, cy, 1.8, 0, Math.PI * 2);
    context.arc(cx + 2.5, cy, 1.8, 0, Math.PI * 2);
    context.fill();
    return;
  }
  // A little hop as they go.
  const hop = chaser.state === "den" ? 0 : -Math.abs(Math.sin(now / 90 + chaser.home.x)) * 1.2;
  drawHead(
    context,
    cx,
    cy + hop,
    chaser.who,
    {
      face: same(chaser.dir, NONE) ? { x: 0, y: 0.3 } : chaser.dir,
      mouth: null,
      mood: look === "hunt" ? "keen" : "worried",
      tint: look === "timid" ? "rgba(96,165,250,0.5)" : look === "blink" ? "rgba(255,255,255,0.55)" : undefined,
    },
    image,
  );
}
