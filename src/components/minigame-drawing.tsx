"use client";

import { useEffect, useRef, useState } from "react";
import type { MinigameProps } from "@/components/minigames";
import { strings } from "@/lib/strings";

/*
 * Birka's minigame: a drawing of big pixels. Pick one of 16 colours (or the eraser) and a brush
 * of 1, 2 or 3 cells, then tap or drag over the paper. The drawing is kept on this device.
 */

/** The paper, in cells. */
const COLUMNS = 16;
const ROWS = 22;
/** Pixels per cell on the canvas itself (it is scaled to the screen). */
const CELL = 32;

const COLORS = [
  "#1f2937", "#9ca3af", "#ffffff", "#8b5a2b",
  "#ef4444", "#f97316", "#facc15", "#fde68a",
  "#22c55e", "#86efac", "#14b8a6", "#7dd3fc",
  "#3b82f6", "#8b5cf6", "#f472b6", "#fbcfe8",
] as const;

const BRUSHES = [1, 2, 3] as const;

/** A cell holds 0 (empty) or a colour's place in COLORS plus one. */
type Cells = Uint8Array;

const storageKey = (memberId: string) => `minigame-drawing-${memberId}`;

function load(memberId: string): Cells {
  const cells = new Uint8Array(COLUMNS * ROWS);
  try {
    const saved = localStorage.getItem(storageKey(memberId));
    if (saved && saved.length === cells.length) {
      for (let i = 0; i < cells.length; i++) cells[i] = Math.min(parseInt(saved[i], 17) || 0, COLORS.length);
    }
  } catch {}
  return cells;
}

function save(memberId: string, cells: Cells) {
  try {
    // One character per cell: 0 empty, 1–g a colour.
    localStorage.setItem(storageKey(memberId), Array.from(cells, (cell) => cell.toString(17)).join(""));
  } catch {}
}

export function DrawingGame({ member, onExit }: MinigameProps) {
  const t = strings.minigame.drawing;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cellsRef = useRef<Cells>(new Uint8Array(COLUMNS * ROWS));
  /** The colour painted: its place in COLORS plus one, or 0 for the eraser. Starts on red, which shows on any sky. */
  const [paint, setPaint] = useState(5);
  const [brush, setBrush] = useState<(typeof BRUSHES)[number]>(1);
  const paintRef = useRef(paint);
  const brushRef = useRef(brush);
  useEffect(() => {
    paintRef.current = paint;
    brushRef.current = brush;
  }, [paint, brush]);

  const draw = () => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const cells = cellsRef.current;
    // Empty cells stay see-through: the sky and the grass are the paper.
    context.clearRect(0, 0, COLUMNS * CELL, ROWS * CELL);
    for (let i = 0; i < cells.length; i++) {
      if (!cells[i]) continue;
      context.fillStyle = COLORS[cells[i] - 1];
      context.fillRect((i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL, CELL, CELL);
    }
    // Faint lines between the cells, so the pixels are easy to aim at: a light and a dark one
    // side by side, to show on a night sky as well as on a bright one.
    context.lineWidth = 1;
    for (const [color, offset] of [["rgba(255,255,255,0.28)", 0.5], ["rgba(0,0,0,0.14)", 1.5]] as const) {
      context.strokeStyle = color;
      context.beginPath();
      for (let x = 1; x < COLUMNS; x++) {
        context.moveTo(x * CELL + offset, 0);
        context.lineTo(x * CELL + offset, ROWS * CELL);
      }
      for (let y = 1; y < ROWS; y++) {
        context.moveTo(0, y * CELL + offset);
        context.lineTo(COLUMNS * CELL, y * CELL + offset);
      }
      context.stroke();
    }
  };

  useEffect(() => {
    cellsRef.current = load(member.id);
    draw();
  }, [member.id]);

  // Painting: a tap paints the brush at that cell; a drag paints every cell along the way.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let last: { x: number; y: number } | null = null;
    let pointer: number | null = null;
    const cellAt = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.floor(((event.clientX - rect.left) / rect.width) * COLUMNS),
        y: Math.floor(((event.clientY - rect.top) / rect.height) * ROWS),
      };
    };
    const stamp = (x: number, y: number) => {
      const size = brushRef.current;
      // Centred on the cell (a 2 brush reaches right and down).
      const from = -Math.floor((size - 1) / 2);
      for (let dy = from; dy < from + size; dy++) {
        for (let dx = from; dx < from + size; dx++) {
          const cx = x + dx;
          const cy = y + dy;
          if (cx >= 0 && cx < COLUMNS && cy >= 0 && cy < ROWS) cellsRef.current[cy * COLUMNS + cx] = paintRef.current;
        }
      }
    };
    const line = (to: { x: number; y: number }) => {
      const from = last ?? to;
      const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);
      for (let i = 0; i <= steps; i++) {
        stamp(Math.round(from.x + ((to.x - from.x) * i) / steps), Math.round(from.y + ((to.y - from.y) * i) / steps));
      }
      last = to;
      draw();
    };
    const down = (event: PointerEvent) => {
      if (pointer !== null) return;
      pointer = event.pointerId;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {}
      last = null;
      line(cellAt(event));
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const cell = cellAt(event);
      if (last && cell.x === last.x && cell.y === last.y) return;
      line(cell);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      last = null;
      save(member.id, cellsRef.current);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
  }, [member.id]);

  const clear = () => {
    if (!window.confirm(t.confirmClear)) return;
    cellsRef.current.fill(0);
    draw();
    save(member.id, cellsRef.current);
  };

  const ring = "ring-2 ring-lilac ring-offset-2 ring-offset-night";
  return (
    <div className="mx-auto flex h-full max-w-md flex-col gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onExit} className="rounded-xl bg-lilac px-3 py-2 font-semibold text-night hover:bg-lilac/90">
          {strings.minigame.back}
        </button>
        <h1 className="truncate text-lg font-semibold">{t.title(member.name)}</h1>
        <button type="button" onClick={clear} className="rounded-xl px-3 py-2 font-semibold ring-1 ring-stone-300 hover:bg-white/5">
          {t.clear}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        <canvas
          ref={canvasRef}
          width={COLUMNS * CELL}
          height={ROWS * CELL}
          aria-label={t.paper}
          className="max-h-full max-w-full touch-none rounded-lg ring-2 ring-[#ffffff80]"
          style={{ aspectRatio: `${COLUMNS} / ${ROWS}` }}
        />
      </div>

      <div className="grid grid-cols-8 gap-2" role="radiogroup" aria-label={t.colors}>
        {COLORS.map((color, index) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={paint === index + 1}
            aria-label={t.color(index + 1)}
            onClick={() => setPaint(index + 1)}
            className={`h-10 rounded-lg ring-1 ring-black/20 ${paint === index + 1 ? ring : ""}`}
            style={{ background: color }}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        {BRUSHES.map((size) => (
          <button
            key={size}
            type="button"
            aria-pressed={brush === size}
            aria-label={t.brush(size)}
            onClick={() => setBrush(size)}
            className={`flex h-12 flex-1 items-center justify-center rounded-lg bg-white/10 ${brush === size ? ring : ""}`}
          >
            <span className="block rounded-[2px] bg-stone-900" style={{ width: size * 8, height: size * 8 }} />
          </button>
        ))}
        <button
          type="button"
          aria-pressed={paint === 0}
          onClick={() => setPaint(0)}
          className={`flex h-12 flex-[1.6] items-center justify-center gap-1.5 rounded-lg bg-white/10 font-semibold ${paint === 0 ? ring : ""}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <path d="M4 15l9-9 6 6-9 9H6z" />
            <path d="M9 10l6 6M10 21h10" strokeLinecap="round" />
          </svg>
          {t.eraser}
        </button>
      </div>
    </div>
  );
}
