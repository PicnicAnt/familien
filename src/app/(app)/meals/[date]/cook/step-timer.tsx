"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatClock, formatDuration } from "@/lib/step-parts";
import { strings } from "@/lib/strings";

const t = strings.meals.cook;

/** How long the alarm rings at most before it stops by itself. */
const RING_MS = 60_000;

type State =
  | { kind: "idle" }
  | { kind: "running"; endsAt: number }
  | { kind: "paused"; left: number }
  | { kind: "done" };

/** A short kitchen-timer chime with the Web Audio API: three soft beeps. */
function chime(audio: AudioContext) {
  const now = audio.currentTime;
  for (let beep = 0; beep < 3; beep++) {
    const start = now + beep * 0.28;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = "sine";
    tone.frequency.value = beep === 2 ? 1175 : 880;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.25);
  }
}

/**
 * A timer for a time named in a step ("30 minutter"): start, pause, go on, start over. When it
 * runs out it chimes (and vibrates) every two seconds until tapped, at most a minute. The time
 * left is worked out from the clock, so it stays right while the screen is busy elsewhere.
 */
export function StepTimer({ seconds, label }: { seconds: number; label: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [now, setNow] = useState(0);
  const audio = useRef<AudioContext | null>(null);

  // Tick while running; ring when done.
  useEffect(() => {
    if (state.kind !== "running") return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= state.endsAt) setState({ kind: "done" });
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  useEffect(() => {
    if (state.kind !== "done") return;
    const ring = () => {
      if (audio.current) chime(audio.current);
      navigator.vibrate?.([300, 150, 300]);
    };
    ring();
    const timer = setInterval(ring, 2000);
    const stop = setTimeout(() => clearInterval(timer), RING_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [state]);

  useEffect(() => () => void audio.current?.close(), []);

  function start(left: number) {
    // Sound may only start from a tap, so the audio is set up here, on the first one.
    if (!audio.current) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context) audio.current = new Context();
    }
    void audio.current?.resume();
    const time = Date.now();
    setNow(time);
    setState({ kind: "running", endsAt: time + left * 1000 });
  }

  const left = state.kind === "running" ? (state.endsAt - now) / 1000 : state.kind === "paused" ? state.left : seconds;
  const done = state.kind === "done";
  const progress = done ? 1 : Math.min(Math.max(1 - left / seconds, 0), 1);

  function tap() {
    if (state.kind === "done") setState({ kind: "idle" });
    else if (state.kind === "running") setState({ kind: "paused", left });
    else start(left);
  }

  const action =
    state.kind === "done" ? t.timerDoneFor(label) : state.kind === "running" ? t.timerPause(label) : t.timerStart(label);

  return (
    <div
      className={`flex w-full items-center gap-3 rounded-2xl p-2 pr-3 transition ${
        done ? "animate-pulse bg-mint/20 ring-2 ring-mint" : state.kind === "idle" ? "bg-stone-100/60" : "bg-lilac/15 ring-1 ring-lilac/50"
      }`}
    >
      <button type="button" onClick={tap} aria-label={action} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Ring progress={progress} done={done}>
          {done ? <BellIcon /> : state.kind === "running" ? <PauseIcon /> : state.kind === "paused" ? <PlayIcon /> : <StopwatchIcon />}
        </Ring>
        <span className="min-w-0">
          <span className="block text-2xl leading-tight font-bold text-stone-950 tabular-nums">
            {done ? t.timerDone : state.kind === "idle" ? formatDuration(seconds) : formatClock(left)}
          </span>
          <span className="block text-sm text-stone-600">
            {done
              ? t.timerTapToStop
              : state.kind === "running"
                ? t.timerLeftOf(formatDuration(seconds))
                : state.kind === "paused"
                  ? t.timerPaused
                  : t.timerTapToStart}
          </span>
        </span>
      </button>
      {state.kind !== "idle" && !done && (
        <button
          type="button"
          onClick={() => setState({ kind: "idle" })}
          aria-label={t.timerReset(label)}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <ResetIcon />
        </button>
      )}
    </div>
  );
}

/** A circle that fills clockwise from the top as the time runs, with an icon in the middle. */
function Ring({ progress, done, children }: { progress: number; done: boolean; children: ReactNode }) {
  const radius = 21;
  const length = 2 * Math.PI * radius;
  return (
    <span className="relative flex size-12 shrink-0 items-center justify-center">
      <svg aria-hidden viewBox="0 0 48 48" className="absolute inset-0 size-12 -rotate-90">
        <circle cx="24" cy="24" r={radius} fill="none" strokeWidth="4" className="stroke-stone-300" />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - progress)}
          className={`transition-[stroke-dashoffset] duration-300 ease-linear ${done ? "stroke-mint" : "stroke-lilac"}`}
        />
      </svg>
      <span className={`relative ${done ? "text-mint" : "text-stone-900"}`}>{children}</span>
    </span>
  );
}

function StopwatchIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
      <circle cx="12" cy="14" r="7" />
      <path d="M12 14V10.5M10 3h4M19 7l-1.5 1.5" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-current">
      <path d="M6 4l10 6-10 6z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-current">
      <path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </svg>
  );
}
