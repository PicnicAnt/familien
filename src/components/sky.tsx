"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { HOME, SKIES, phaseForHour, weatherKind, type SkyPhase, type Weather } from "@/lib/sky";
import { strings } from "@/lib/strings";

const WEATHER_API = "https://api.open-meteo.com/v1/forecast";
const CACHE_KEY = "familien.weather";
const CACHE_MS = 30 * 60 * 1000;

type SkyState = { phase: SkyPhase; weather: Weather | null };
const SkyContext = createContext<SkyState>({ phase: "night", weather: null });

/** The phone's position, or null when it isn't shared (asked once; the browser remembers the answer). */
function currentPosition(): Promise<GeolocationCoordinates | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60 * 60 * 1000 },
    ),
  );
}

function cachedWeather(): { at: number; weather: Weather } | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as { at: number; weather: Weather } | null;
  } catch {
    // A broken cache entry: fetch again.
    return null;
  }
}

async function loadWeather(): Promise<Weather | null> {
  const cached = cachedWeather();
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.weather;
  const coords = await currentPosition();
  // Two decimals (about 1 km) is plenty for the weather.
  const latitude = (coords?.latitude ?? HOME.latitude).toFixed(2);
  const longitude = (coords?.longitude ?? HOME.longitude).toFixed(2);
  const response = await fetch(
    `${WEATHER_API}?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code`,
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
  if (typeof body.current?.temperature_2m !== "number" || typeof body.current.weather_code !== "number") return null;
  const weather: Weather = {
    kind: weatherKind(body.current.weather_code),
    temperature: Math.round(body.current.temperature_2m),
    place: coords ? null : HOME.name,
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), weather }));
  return weather;
}

/**
 * Keeps the time of day and the weather for the sky and the weather pill.
 * `initialPhase` comes from the server (Copenhagen time), so the first paint matches.
 */
export function SkyProvider({ initialPhase, children }: { initialPhase: SkyPhase; children: ReactNode }) {
  const [phase, setPhase] = useState(initialPhase);
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    const update = () => setPhase(phaseForHour(new Date().getHours()));
    update();
    const timer = setInterval(update, 5 * 60 * 1000);
    let active = true;
    // The last known weather straight away (before any network), even if old.
    void Promise.resolve().then(() => {
      const cached = cachedWeather();
      if (active && cached) setWeather(cached.weather);
    });
    const refresh = () =>
      loadWeather()
        .then((value) => active && value && setWeather(value))
        .catch(() => undefined);
    void refresh();
    const weatherTimer = setInterval(refresh, CACHE_MS);
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(weatherTimer);
    };
  }, []);

  return <SkyContext.Provider value={{ phase, weather }}>{children}</SkyContext.Provider>;
}

export function useSky() {
  return useContext(SkyContext);
}

const STARS = [
  [8, 30], [30, 70], [54, 24], [76, 60], [92, 40], [64, 150], [20, 120], [44, 180],
  [4, 210], [86, 230], [36, 250], [14, 300], [70, 280], [94, 320],
] as const;

/** The animated sky behind every page: gradient, sun or moon, stars, clouds, rain or snow. */
export function SkyBackground() {
  const { phase, weather } = useSky();
  const sky = SKIES[phase];
  // Until the weather is known, only the gradient (and the stars at night): a sun drawn
  // for "clear" would flash and vanish when the weather turns out to be rain.
  const known = weather !== null;
  const kind = weather?.kind ?? "clear";
  const clear = kind === "clear";
  const wet = kind === "rain" || kind === "snow";

  const starCount = phase === "night" ? (clear ? STARS.length : 5) : phase === "evening" && clear ? 6 : 0;
  const cloudCount = !known ? 0 : clear ? (phase === "day" ? 1 : 0) : 3;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ background: sky.base }}>
      <div
        className="absolute inset-x-0 top-0 h-[420px] transition-colors duration-1000"
        style={{ background: `linear-gradient(180deg, ${sky.top} 0%, ${sky.mid} 50%, ${sky.base} 100%)` }}
      />
      {STARS.slice(0, starCount).map(([x, y], index) => (
        <span
          key={index}
          className="sky-anim absolute rounded-full bg-[#fff]"
          style={{
            left: `${x}%`,
            top: y,
            width: index % 4 === 0 ? 2.5 : 1.6,
            height: index % 4 === 0 ? 2.5 : 1.6,
            animationName: "sky-twinkle",
            animationDuration: `${2.5 + (index % 5) * 0.7}s`,
            animationTimingFunction: "ease-in-out",
            animationDelay: `${-index * 0.9}s`,
          }}
        />
      ))}
      {known && phase === "night" && !wet && (
        <svg
          className="sky-anim absolute"
          style={{ left: "calc(100% - 90px)", top: 104, animationName: "sky-glow", animationDuration: "6s", animationTimingFunction: "ease-in-out" }}
          width="64"
          height="64"
          viewBox="0 0 64 64"
        >
          <path d="M40 8 a26 26 0 1 0 18 40 a20 20 0 1 1 -18 -40z" fill="#ffe08a" />
        </svg>
      )}
      {known && sky.sun && !wet && (
        <span
          className="sky-anim absolute size-14 rounded-full"
          style={{
            left: sky.sun.left,
            top: sky.sun.top,
            background: sky.sun.color,
            boxShadow: `0 0 40px 14px ${sky.sun.glow}`,
            animationName: "sky-glow",
            animationDuration: "5s",
            animationTimingFunction: "ease-in-out",
          }}
        />
      )}
      {Array.from({ length: cloudCount }, (_, index) => (
        <svg
          key={index}
          className="sky-anim absolute left-0"
          style={{
            top: 40 + index * 70,
            opacity: clear ? 0.5 : 0.9 - index * 0.15,
            animationName: "sky-drift",
            animationDuration: `${70 + index * 25}s`,
            animationDelay: `${-(index * 31 + 10)}s`,
          }}
          width={150 - index * 25}
          height={62 - index * 10}
          viewBox="0 0 120 50"
        >
          <path
            d="M18 46 a16 16 0 0 1 4 -31 a22 22 0 0 1 40 -6 a18 18 0 0 1 32 10 a14 14 0 0 1 8 27 z"
            fill={sky.cloud}
          />
        </svg>
      ))}
      {kind === "rain" &&
        Array.from({ length: 40 }, (_, index) => (
          <span
            key={index}
            className="sky-anim absolute top-0 h-3.5 w-[1.5px] rounded-full bg-[#9fc3ff] opacity-50"
            style={{
              left: `${(index * 2.5 + (index % 3) * 1.3) % 100}%`,
              animationName: "sky-rain",
              animationDuration: `${0.8 + (index % 4) * 0.15}s`,
              animationDelay: `${-((index * 0.37) % 1.5)}s`,
            }}
          />
        ))}
      {kind === "snow" &&
        Array.from({ length: 34 }, (_, index) => (
          <span
            key={index}
            className="sky-anim absolute top-0 rounded-full bg-[#fff] opacity-80"
            style={{
              left: `${(index * 3 + (index % 4) * 1.7) % 100}%`,
              width: 3 + (index % 3),
              height: 3 + (index % 3),
              animationName: "sky-snow",
              animationDuration: `${7 + (index % 5) * 1.5}s`,
              animationDelay: `${-((index * 1.3) % 12)}s`,
            }}
          />
        ))}
    </div>
  );
}

const WEATHER_TEXT = {
  clear: strings.sky.clear,
  cloudy: strings.sky.cloudy,
  rain: strings.sky.rain,
  snow: strings.sky.snow,
} as const;

/** "Regn, 6° · Aabybro". Hidden until the weather is known. */
export function WeatherPill() {
  const { weather } = useSky();
  if (!weather) return null;
  const text = `${WEATHER_TEXT[weather.kind]}, ${weather.temperature}°${weather.place ? ` · ${weather.place}` : ""}`;
  return (
    <p className="mt-2 inline-flex items-center rounded-full border border-[rgba(255,255,255,0.14)] bg-night/40 px-3 py-1 text-sm font-medium text-stone-800">
      {text}
    </p>
  );
}

const GREETINGS = {
  morning: strings.sky.goodMorning,
  day: strings.sky.goodDay,
  evening: strings.sky.goodEvening,
  night: strings.sky.goodNight,
} as const;

/** "Godmorgen, Martin" – follows the time of day. */
export function Greeting({ name }: { name: string }) {
  const { phase } = useSky();
  return (
    <h1 className="text-3xl font-bold tracking-tight">
      {GREETINGS[phase]}, {name}
    </h1>
  );
}
