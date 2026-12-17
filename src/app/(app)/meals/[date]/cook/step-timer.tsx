"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cancelCookTimer, scheduleCookTimer } from "@/app/(app)/push-actions";
import { ensurePush } from "@/lib/push-client";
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
export function StepTimer({ seconds, label, dish }: { seconds: number; label: string; dish: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [now, setNow] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  // The server's copy of the running timer, which sends a push message when it ends: the page
  // may be asleep by then (screen off, another app).
  const pushed = useRef<Promise<string | null> | null>(null);
  const android = useSyncExternalStore(noChange, isAndroid, () => false);

  function unschedule() {
    const id = pushed.current;
    pushed.current = null;
    void id?.then((value) => (value ? cancelCookTimer(value) : undefined)).catch(() => {});
  }

  function schedule(endsAt: number) {
    unschedule();
    pushed.current = ensurePush()
      .then((ok) =>
        ok
          ? scheduleCookTimer({ endsAt, title: t.pushTitle, body: t.pushBody(label, dish), url: location.pathname })
          : null,
      )
      .catch(() => null);
  }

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
    const endsAt = time + left * 1000;
    setState({ kind: "running", endsAt });
    schedule(endsAt);
  }

  const left = state.kind === "running" ? (state.endsAt - now) / 1000 : state.kind === "paused" ? state.left : seconds;
  const done = state.kind === "done";
  const progress = done ? 1 : Math.min(Math.max(1 - left / seconds, 0), 1);

  function tap() {
    if (state.kind === "done") {
      pushed.current = null;
      setState({ kind: "idle" });
    } else if (state.kind === "running") {
      unschedule();
      setState({ kind: "paused", left });
    } else start(left);
  }

  const action =
    state.kind === "done" ? t.timerDoneFor(label) : state.kind === "running" ? t.timerPause(label) : t.timerStart(label);

  return (
    // A column on the right of the step: a big ring with the icon, the time under it.
    <div className="flex w-[6.5rem] flex-col items-center gap-1">
      <button
        type="button"
        onClick={tap}
        aria-label={action}
        className={`flex flex-col items-center gap-1 rounded-2xl p-1.5 ${done ? "animate-pulse" : ""}`}
      >
        <Ring progress={progress} done={done} active={state.kind !== "idle"}>
          {done ? <BellIcon /> : state.kind === "running" ? <PauseIcon /> : state.kind === "paused" ? <PlayIcon /> : <StopwatchIcon />}
        </Ring>
        <span
          className={`text-2xl leading-tight font-bold whitespace-nowrap tabular-nums ${done ? "text-mint" : "text-stone-950"}`}
        >
          {done ? t.timerDoneShort : state.kind === "idle" ? formatDuration(seconds) : formatClock(left)}
        </span>
      </button>
      {state.kind !== "idle" && !done && (
        <button
          type="button"
          onClick={() => {
            unschedule();
            setState({ kind: "idle" });
          }}
          aria-label={t.timerReset(label)}
          className="flex size-11 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <ResetIcon />
        </button>
      )}
      {android && state.kind === "idle" && (
        // The phone's own Clock app, through an Android intent link. Chrome may refuse to open it.
        <a
          href={phoneTimerLink(seconds, `${dish}: ${label}`)}
          aria-label={t.timerPhoneFor(label)}
          className="flex min-h-11 flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 text-center text-xs leading-tight font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <PhoneIcon />
          {t.timerPhone}
        </a>
      )}
    </div>
  );
}

const noChange = () => () => {};
const isAndroid = () => /Android/i.test(navigator.userAgent);

/** An Android intent link that asks the Clock app to start a timer. */
function phoneTimerLink(seconds: number, message: string): string {
  return (
    "intent:#Intent;action=android.intent.action.SET_TIMER;" +
    `i.android.intent.extra.alarm.LENGTH=${Math.round(seconds)};` +
    `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(message)};` +
    "B.android.intent.extra.alarm.SKIP_UI=false;end"
  );
}

function PhoneIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.6]">
      <rect x="6" y="2.5" width="8" height="15" rx="1.8" />
      <path d="M9 15h2" strokeLinecap="round" />
    </svg>
  );
}

/** A circle that fills clockwise from the top as the time runs, with an icon in the middle. */
function Ring({ progress, done, active, children }: { progress: number; done: boolean; active: boolean; children: ReactNode }) {
  const radius = 32;
  const length = 2 * Math.PI * radius;
  return (
    <span
      className={`relative flex size-[5.75rem] shrink-0 items-center justify-center rounded-full ${
        done ? "bg-mint/20" : active ? "bg-lilac/15" : "bg-stone-100/70"
      }`}
    >
      <svg aria-hidden viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90">
        <circle cx="36" cy="36" r={radius} fill="none" strokeWidth="5" className="stroke-stone-300" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - progress)}
          className={`transition-[stroke-dashoffset] duration-300 ease-linear ${done ? "stroke-mint" : "stroke-lilac"}`}
        />
      </svg>
      <span className={`relative [&_svg]:size-10 ${done ? "text-mint" : "text-stone-900"}`}>{children}</span>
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
