"use client";

import { useEffect, useRef, useState } from "react";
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
  const base = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold tabular-nums ring-1";

  if (state.kind === "done") {
    return (
      <button
        type="button"
        onClick={() => setState({ kind: "idle" })}
        className={`${base} animate-pulse bg-mint text-night ring-mint`}
        aria-label={t.timerDoneFor(label)}
      >
        <BellIcon />
        {t.timerDone}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => (state.kind === "running" ? setState({ kind: "paused", left }) : start(left))}
        aria-label={state.kind === "running" ? t.timerPause(label) : t.timerStart(label)}
        className={`${base} ${
          state.kind === "running"
            ? "bg-lilac text-night ring-lilac"
            : state.kind === "paused"
              ? "bg-lilac/20 text-stone-900 ring-lilac/60"
              : "text-stone-800 ring-stone-300 hover:bg-stone-100"
        }`}
      >
        {state.kind === "running" ? <PauseIcon /> : <PlayIcon />}
        {state.kind === "idle" ? formatDuration(seconds) : formatClock(left)}
      </button>
      {state.kind !== "idle" && (
        <button
          type="button"
          onClick={() => setState({ kind: "idle" })}
          aria-label={t.timerReset(label)}
          className="flex size-11 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <ResetIcon />
        </button>
      )}
    </span>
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
