"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  HOME,
  SKIES,
  beaufort,
  phaseForHour,
  weatherKind,
  windColor,
  type ForecastHour,
  type SkyPhase,
  type Weather,
  type WeatherKind,
} from "@/lib/sky";
import { strings } from "@/lib/strings";
import { Fold } from "@/components/fold";
import { TIME_ZONE } from "@/lib/dates";
import { WEEKDAYS } from "@/lib/schedule";

const WEATHER_API = "https://api.open-meteo.com/v1/forecast";
const CACHE_KEY = "familien.weather";
const CACHE_MS = 30 * 60 * 1000;
/** Today and the week after it, so the last day shown has its closing midnight. */
const FORECAST_DAYS = 8;

/**
 * A pretend time of day, day of the week and/or weather, to see how the app looks then: the sky,
 * and what the family does on the grass by their schedules (kept on this device).
 * minutes: since midnight; weekday: Monday = 0.
 */
export type SkySimulation = { minutes?: number; weekday?: number; weather?: WeatherKind; temperature?: number; wind?: number };

const isSimulated = (value: SkySimulation) =>
  value.minutes !== undefined || value.weekday !== undefined || Boolean(value.weather) || value.temperature !== undefined || value.wind !== undefined;

/** Now, or the pretend time and day of this week. */
export function simulatedNow(simulation: SkySimulation): Date {
  const date = new Date();
  if (simulation.weekday !== undefined) date.setDate(date.getDate() + simulation.weekday - ((date.getDay() + 6) % 7));
  if (simulation.minutes !== undefined) date.setHours(Math.floor(simulation.minutes / 60), simulation.minutes % 60, 0, 0);
  return date;
}
/** The range of the pretend temperature, in °C. */
const SIMULATED_MIN = -20;
const SIMULATED_MAX = 35;
/** The hardest pretend wind, in m/s. */
const SIMULATED_WIND_MAX = 35;
const SIMULATION_KEY = "familien.skySimulation";

type SkyState = {
  phase: SkyPhase;
  weather: Weather | null;
  /** The wind this hour in m/s, or the pretend one; null until it is known. */
  wind: number | null;
  /** The real hours of today and the week ahead, never simulated. Null while loading, empty when it failed. */
  forecast: ForecastHour[] | null;
  /** The current hour in the family's time zone, "2026-12-24T09:00"; null before the browser has started. */
  hour: string | null;
  simulation: SkySimulation;
  /** Changes part of the simulation; undefined in a part means the real one. */
  setSimulation: (change: SkySimulation) => void;
};
const SkyContext = createContext<SkyState>({
  phase: "night",
  weather: null,
  wind: null,
  forecast: null,
  hour: null,
  simulation: {},
  setSimulation: () => undefined,
});

function readSimulation(): SkySimulation {
  try {
    const value = JSON.parse(localStorage.getItem(SIMULATION_KEY) ?? "{}") as SkySimulation;
    if (!value || typeof value !== "object") return {};
    if (typeof value.temperature !== "number") delete value.temperature;
    if (typeof value.wind !== "number") delete value.wind;
    if (typeof value.minutes !== "number") delete value.minutes;
    if (typeof value.weekday !== "number") delete value.weekday;
    // From before: a pretend part of the day, now a time.
    delete (value as { phase?: unknown }).phase;
    return value;
  } catch {
    return {};
  }
}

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

/** `hours` is missing in entries from before the forecast. */
type CachedWeather = { at: number; weather: Weather; hours?: ForecastHour[] };

const hourFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
});

/** The hour it is, as the forecast writes it: "2026-12-24T09:00". */
const currentHour = () => `${hourFormat.format(new Date()).replace(" ", "T")}:00`;

function cachedWeather(): CachedWeather | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as CachedWeather | null;
  } catch {
    // A broken cache entry: fetch again.
    return null;
  }
}

type HourlyBody = {
  time?: string[];
  temperature_2m?: (number | null)[];
  weather_code?: (number | null)[];
  is_day?: (number | null)[];
  precipitation?: (number | null)[];
  wind_speed_10m?: (number | null)[];
};

function forecastHours(hourly: HourlyBody | undefined): ForecastHour[] {
  return (hourly?.time ?? []).flatMap((time, index) => {
    const temperature = hourly?.temperature_2m?.[index];
    const code = hourly?.weather_code?.[index];
    if (typeof temperature !== "number" || typeof code !== "number") return [];
    return {
      time,
      kind: weatherKind(code),
      temperature,
      light: hourly?.is_day?.[index] !== 0,
      // Open-Meteo gives the hour before each time; the forecast shows the hour from it.
      wet: hourly?.precipitation?.[index + 1] ?? 0,
      wind: Math.round(hourly?.wind_speed_10m?.[index] ?? 0),
    };
  });
}

async function loadWeather(): Promise<CachedWeather | null> {
  const cached = cachedWeather();
  // One saved by an older version of the app has fewer days: fetched again at once.
  const isWhole = (cached?.hours?.length ?? 0) > (FORECAST_DAYS - 1) * 24;
  if (cached && isWhole && Date.now() - cached.at < CACHE_MS) return cached;
  const coords = await currentPosition();
  // Two decimals (about 1 km) is plenty for the weather.
  const latitude = (coords?.latitude ?? HOME.latitude).toFixed(2);
  const longitude = (coords?.longitude ?? HOME.longitude).toFixed(2);
  const response = await fetch(
    `${WEATHER_API}?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code` +
      `&hourly=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m&wind_speed_unit=ms` +
      `&timezone=${encodeURIComponent(TIME_ZONE)}&forecast_days=${FORECAST_DAYS}`,
  );
  if (!response.ok) return null;
  const body = (await response.json()) as {
    current?: { temperature_2m?: number; weather_code?: number };
    hourly?: HourlyBody;
  };
  if (typeof body.current?.temperature_2m !== "number" || typeof body.current.weather_code !== "number") return null;
  const weather: Weather = {
    kind: weatherKind(body.current.weather_code),
    temperature: Math.round(body.current.temperature_2m),
    place: coords ? null : HOME.name,
  };
  const loaded: CachedWeather = { at: Date.now(), weather, hours: forecastHours(body.hourly) };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(loaded));
  } catch {
    // Private mode: fetched again next time.
  }
  return loaded;
}

/**
 * Keeps the time of day and the weather for the sky and the weather pill.
 * `initialPhase` comes from the server (Copenhagen time), so the first paint matches.
 */
export function SkyProvider({ initialPhase, children }: { initialPhase: SkyPhase; children: ReactNode }) {
  const [phase, setPhase] = useState(initialPhase);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [forecast, setForecast] = useState<ForecastHour[] | null>(null);
  const [hour, setHour] = useState<string | null>(null);
  const [simulation, setSimulationState] = useState<SkySimulation>({});

  function setSimulation(change: SkySimulation) {
    setSimulationState((current) => {
      const value = { ...current, ...change };
      try {
        if (isSimulated(value)) localStorage.setItem(SIMULATION_KEY, JSON.stringify(value));
        else localStorage.removeItem(SIMULATION_KEY);
      } catch {
        // Private mode: the simulation lasts until the page is reloaded.
      }
      return value;
    });
  }

  useEffect(() => {
    // After the first paint, so it matches the server's.
    void Promise.resolve().then(() => setSimulationState(readSimulation()));
  }, []);

  useEffect(() => {
    const update = () => {
      setPhase(phaseForHour(new Date().getHours()));
      setHour(currentHour());
    };
    update();
    const timer = setInterval(update, 5 * 60 * 1000);
    let active = true;
    const show = (value: CachedWeather) => {
      setWeather(value.weather);
      if (value.hours) setForecast(value.hours);
    };
    // The last known weather straight away (before any network), even if old.
    void Promise.resolve().then(() => {
      const cached = cachedWeather();
      if (active && cached) show(cached);
    });
    const refresh = () =>
      loadWeather()
        .catch(() => null)
        .then((value) => {
          if (!active) return;
          if (value) show(value);
          else setForecast((current) => current ?? []);
        });
    void refresh();
    const weatherTimer = setInterval(refresh, CACHE_MS);
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(weatherTimer);
    };
  }, []);

  const simulatedWeather: Weather | null = simulation.weather
    ? {
        kind: simulation.weather,
        // Snow on a mild day would look odd in the grass.
        temperature:
          simulation.weather === "snow" ? Math.min(weather?.temperature ?? -2, -1) : (weather?.temperature ?? 12),
        place: weather?.place ?? HOME.name,
      }
    : weather;
  // A pretend temperature wins over both (also snow at 20°, if that is what you want to see).
  const shownWeather: Weather | null =
    simulation.temperature !== undefined
      ? { kind: simulatedWeather?.kind ?? "clear", place: simulatedWeather?.place ?? HOME.name, temperature: simulation.temperature }
      : simulatedWeather;

  return (
    <SkyContext.Provider
      value={{
        phase: simulation.minutes !== undefined ? phaseForHour(Math.floor(simulation.minutes / 60)) : phase,
        weather: shownWeather,
        wind: simulation.wind ?? forecast?.find((item) => item.time === hour)?.wind ?? null,
        forecast,
        hour,
        simulation,
        setSimulation,
      }}
    >
      {children}
    </SkyContext.Provider>
  );
}

export function useSky() {
  return useContext(SkyContext);
}

const STARS = [
  [8, 30], [30, 70], [54, 24], [76, 60], [92, 40], [64, 150], [20, 120], [44, 180],
  [4, 210], [86, 230], [36, 250], [14, 300], [70, 280], [94, 320],
] as const;

/** A fixed pseudo-random sequence (0–1), so server and browser draw the same stars. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

const NIGHT_STARS = (() => {
  const random = seeded(42);
  return Array.from({ length: 90 }, () => {
    const size = random();
    // Rounded, so the server's and the browser's styles are the same text (no hydration mismatch).
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      left: round(random() * 100),
      // Denser near the top, thinning out down the screen.
      top: round(Math.pow(random(), 1.6) * 75),
      size: size > 0.92 ? 3 : size > 0.6 ? 2 : 1.5,
      duration: round(2 + random() * 4),
      delay: round(-random() * 6),
      warm: random() > 0.85,
    };
  });
})();

/**
 * The night after 22: a deep sky full of twinkling stars, a glowing moon, a slow aurora
 * and now and then a shooting star. Clouds hide most of it; rain and snow all but the stars.
 */
function NightSky({ clear, wet, known }: { clear: boolean; wet: boolean; known: boolean }) {
  const stars = clear ? NIGHT_STARS : NIGHT_STARS.slice(0, wet ? 12 : 30);
  return (
    <>
      {clear && known && (
        <>
          <span
            className="sky-anim absolute -top-10 -left-1/4 h-64 w-[150%] rounded-[50%] opacity-30 blur-3xl"
            style={{
              background: "linear-gradient(90deg, transparent, #7ee0c3 30%, #6bb8ff 55%, #c9baff 75%, transparent)",
              animationName: "sky-aurora",
              animationDuration: "22s",
              animationTimingFunction: "ease-in-out",
              animationDirection: "alternate",
            }}
          />
          <span
            className="sky-anim absolute top-16 -left-1/3 h-40 w-[140%] rounded-[50%] opacity-20 blur-3xl"
            style={{
              background: "linear-gradient(90deg, transparent, #c9baff 25%, #7ee0c3 60%, transparent)",
              animationName: "sky-aurora",
              animationDuration: "30s",
              animationTimingFunction: "ease-in-out",
              animationDirection: "alternate-reverse",
            }}
          />
        </>
      )}
      {stars.map((star, index) => (
        <span
          key={index}
          className="sky-anim absolute rounded-full"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            background: star.warm ? "#ffe8b0" : "#ffffff",
            boxShadow: star.size >= 3 ? "0 0 6px 1px rgba(255,255,255,0.6)" : undefined,
            animationName: "sky-twinkle",
            animationDuration: `${star.duration}s`,
            animationTimingFunction: "ease-in-out",
            animationDelay: `${star.delay}s`,
          }}
        />
      ))}
      {clear && known && (
        <>
          <span
            className="sky-anim absolute top-[12%] left-[8%] h-px w-24 rounded-full opacity-0"
            style={{
              background: "linear-gradient(90deg, transparent, #fff)",
              animationName: "sky-shoot",
              animationDuration: "11s",
              animationDelay: "3s",
            }}
          />
          <span
            className="sky-anim absolute top-[28%] left-[40%] h-px w-20 rounded-full opacity-0"
            style={{
              background: "linear-gradient(90deg, transparent, #fff)",
              animationName: "sky-shoot",
              animationDuration: "17s",
              animationDelay: "9s",
            }}
          />
        </>
      )}
      {known && !wet && (
        <span
          className="sky-anim absolute size-16 rounded-full"
          style={{
            left: "calc(100% - 100px)",
            top: 96,
            background: "radial-gradient(circle at 35% 35%, #fffaf0 0%, #fff1c9 55%, #f3dc9c 100%)",
            boxShadow: "0 0 50px 18px rgba(255, 236, 180, 0.22), 0 0 120px 50px rgba(201, 186, 255, 0.12)",
            animationName: "sky-glow",
            animationDuration: "7s",
            animationTimingFunction: "ease-in-out",
          }}
        >
          <span className="absolute top-[30%] left-[52%] size-3 rounded-full bg-[#e8d39a] opacity-60" />
          <span className="absolute top-[58%] left-[28%] size-2 rounded-full bg-[#e8d39a] opacity-50" />
          <span className="absolute top-[64%] left-[62%] size-1.5 rounded-full bg-[#e8d39a] opacity-50" />
        </span>
      )}
    </>
  );
}

/**
 * A faint tint for the temperature: none at 0°, warmer (orange) above and colder (icy blue)
 * below, strongest from 25° (or -15°) on.
 */
function temperatureTint(temperature: number): { color: string; opacity: number } {
  if (temperature >= 0) return { color: "#ff8a3d", opacity: Math.min(temperature / 25, 1) * 0.16 };
  return { color: "#7fc8ff", opacity: Math.min(-temperature / 15, 1) * 0.16 };
}

/** From this wind (m/s) gusts are drawn on the sky. */
const GUSTS_FROM = 4;
const GUST_PATHS = [
  "M2 24h118a11 11 0 1 0-11-11",
  "M2 12h96c14 0 24 4 24 12s-12 9-14 2",
  "M2 18c30-10 52 8 84 0s40-6 52-2",
];

/** White streaks blown across the sky: more, faster and clearer the harder it blows. */
function Gusts({ wind }: { wind: number }) {
  if (wind < GUSTS_FROM) return null;
  const count = Math.min(16, Math.round(wind * 0.8));
  // Half of each cycle is the way across (sky-wind).
  const cycle = 44 / wind;
  return Array.from({ length: count }, (_, index) => (
    <svg
      key={index}
      className="sky-anim absolute left-0 fill-none stroke-[#fff] opacity-0"
      style={{
        // Spread evenly down the screen, but not in order.
        top: `${2 + ((index * 37) % 90)}%`,
        ["--gust" as string]: Math.min(0.6, 0.2 + wind * 0.02),
        animationName: "sky-wind",
        animationDuration: `${(cycle * (1 + (index % 4) * 0.15)).toFixed(2)}s`,
        animationDelay: `${(-cycle * ((index * 0.618) % 1)).toFixed(2)}s`,
      }}
      width={110 + (index % 3) * 40}
      viewBox="0 0 140 30"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d={GUST_PATHS[index % GUST_PATHS.length]} />
    </svg>
  ));
}

/** Rain or snow leaning with the wind. Starts further left, so the lean leaves no empty corner. */
function Leaning({ lean, children }: { lean: number; children: ReactNode }) {
  return (
    <div
      className="absolute inset-y-0 right-0 origin-top"
      style={{ left: `${-lean * 100}vh`, transform: `skewX(${Math.atan(lean)}rad)` }}
    >
      {children}
    </div>
  );
}

/** The animated sky behind every page: gradient, sun or moon, stars, clouds, wind, rain or snow. */
export function SkyBackground() {
  const { phase, weather, wind: knownWind } = useSky();
  const wind = knownWind ?? 0;
  const sky = SKIES[phase];
  // Until the weather is known, only the gradient (and the stars at night): a sun drawn
  // for "clear" would flash and vanish when the weather turns out to be rain.
  const known = weather !== null;
  const kind = weather?.kind ?? "clear";
  const clear = kind === "clear";
  const wet = kind === "rain" || kind === "snow";

  // The night has its own, fuller sky (NightSky).
  const starCount = phase === "evening" && clear ? 6 : 0;
  const cloudCount = !known ? 0 : clear ? (phase === "day" ? 1 : 0) : 3;

  // How far rain and snow are blown aside for each step down, and more of them for the wider sky.
  const lean = Math.min(1, wind * (kind === "snow" ? 0.06 : 0.035));
  const drops = (count: number) => Math.round(count * (1 + lean));
  // As before in a gentle wind (4 m/s), slower in a calm, and up to five times as fast in a storm.
  const cloudSpeed = Math.min(5, 0.4 + wind * 0.15);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ background: sky.base }}>
      <div
        className="absolute inset-x-0 top-0 h-[420px] transition-colors duration-1000"
        style={{ background: `linear-gradient(180deg, ${sky.top} 0%, ${sky.mid} 50%, ${sky.base} 100%)` }}
      />
      {weather && (
        <div
          className="absolute inset-0 transition-opacity duration-1000"
          style={{ background: temperatureTint(weather.temperature).color, opacity: temperatureTint(weather.temperature).opacity }}
        />
      )}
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
      {phase === "night" && <NightSky clear={clear} wet={wet} known={known} />}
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
            animationDuration: `${((70 + index * 25) / cloudSpeed).toFixed(1)}s`,
            animationDelay: `${(-(index * 31 + 10) / cloudSpeed).toFixed(1)}s`,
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
      {known && <Gusts wind={wind} />}
      {kind === "rain" && <Leaning lean={lean}>
        {Array.from({ length: drops(40) }, (_, index) => (
          <span
            key={index}
            className="sky-anim absolute top-0 h-3.5 w-[1.5px] rounded-full bg-[#9fc3ff] opacity-50"
            style={{
              left: `${((index * 100) / drops(40) + (index % 3) * 1.3) % 100}%`,
              animationName: "sky-rain",
              animationDuration: `${0.8 + (index % 4) * 0.15}s`,
              animationDelay: `${-((index * 0.37) % 1.5)}s`,
            }}
          />
        ))}
      </Leaning>}
      {kind === "snow" && <Leaning lean={lean}>
        {Array.from({ length: drops(34) }, (_, index) => (
          <span
            key={index}
            className="sky-anim absolute top-0 rounded-full bg-[#fff] opacity-80"
            style={{
              left: `${((index * 100) / drops(34) + (index % 4) * 1.7) % 100}%`,
              width: 3 + (index % 3),
              height: 3 + (index % 3),
              animationName: "sky-snow",
              animationDuration: `${7 + (index % 5) * 1.5}s`,
              animationDelay: `${-((index * 1.3) % 12)}s`,
            }}
          />
        ))}
      </Leaning>}
    </div>
  );
}

export const WEATHER_TEXT = {
  clear: strings.sky.clear,
  cloudy: strings.sky.cloudy,
  rain: strings.sky.rain,
  snow: strings.sky.snow,
} as const;


/** A windsock: it hangs in a calm and rises with each step on the Beaufort scale; from 8 with gusts under it. */
function Windsock({ speed }: { speed: number }) {
  const step = beaufort(speed);
  const color = windColor(speed);
  const gusts = step >= 12 ? 3 : step >= 10 ? 2 : step >= 8 ? 1 : 0;
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 32 32" className="-my-0.5 shrink-0">
      <path d="M5 3v27" stroke="#c3cee8" strokeWidth="2" strokeLinecap="round" />
      <g transform={`rotate(${Math.max(0, 80 - step * 11.5)} 5 9)`}>
        <g
          className="sky-anim"
          style={{
            transformOrigin: "5px 9px",
            animationName: step > 0 ? "sock-flap" : undefined,
            animationDuration: `${Math.max(0.25, 1.8 - step * 0.16).toFixed(2)}s`,
            animationTimingFunction: "ease-in-out",
            animationDirection: "alternate",
          }}
        >
          {/* Five bands, narrower towards the end. */}
          {[0, 1, 2, 3, 4].map((band) => {
            const [from, to] = [6 + band * 4.8, 6 + (band + 1) * 4.8];
            const [wide, narrow] = [5 - band * 0.6, 5 - (band + 1) * 0.6];
            return (
              <path
                key={band}
                d={`M${from} ${9 - wide}L${to} ${9 - narrow}V${9 + narrow}L${from} ${9 + wide}Z`}
                fill={band % 2 === 0 ? color : "#ffffff"}
              />
            );
          })}
        </g>
      </g>
      {Array.from({ length: gusts }, (_, index) => (
        <path key={index} d={`M${10 + index * 2} ${19 + index * 5}h${18 - index * 3}`} stroke={color} strokeWidth="2" strokeLinecap="round" />
      ))}
    </svg>
  );
}

/**
 * "Regn, 6° · Aabybro", and a windsock beside it. Hidden until the weather is known. A tap opens the forecast (`children`).
 */
export function WeatherPill({ children }: { children: ReactNode }) {
  const { weather, wind, simulation } = useSky();
  const [open, setOpen] = useState(false);
  if (!weather) return null;
  const simulated = isSimulated(simulation);
  const windName = strings.sky.beaufort[beaufort(wind ?? 0)];
  const text = `${WEATHER_TEXT[weather.kind]}, ${weather.temperature}°${weather.place ? ` · ${weather.place}` : ""}`;
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex flex-wrap items-center gap-2 text-left text-sm font-medium"
      >
        <span className="sky-chip inline-flex items-center gap-2 rounded-full px-3 py-1">
          {text}
          {simulated && (
            <span className="rounded-full bg-lilac px-2 text-xs font-semibold text-night">{strings.sky.simulated}</span>
          )}
        </span>
        {wind !== null && (
          // Its name is written out while the forecast is open.
          <span className="sky-chip inline-flex items-center gap-1.5 rounded-full px-2 py-1" title={windName}>
            <Windsock speed={wind} />
            <span className={open ? "pr-1" : "sr-only"}>{windName}</span>
          </span>
        )}
      </button>
      {/* The full width of the page: the header keeps room on the right (pr-24) for the sun. */}
      <Fold open={open} className="mt-3 -mr-24">
        {children}
      </Fold>
    </div>
  );
}

/**
 * A foldable part of the forecast that pretends another time of day or weather, to see how the
 * sky and the grass look then.
 */
export function WeatherSimulation() {
  const { weather, wind, simulation, setSimulation } = useSky();
  const [open, setOpen] = useState(false);
  if (!weather) return null;
  return (
    <div className="mt-4 border-t border-[rgba(255,255,255,0.1)] pt-1">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold text-stone-700"
      >
        {strings.sky.simulate}
        <svg aria-hidden viewBox="0 0 20 20" className={`size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition ${open ? "rotate-180" : ""}`}>
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      <Fold open={open}>
        <div className="space-y-3 pt-1">
          <TimeRow value={simulation.minutes} onChange={(minutes) => setSimulation({ minutes })} />
          <SimulationRow
            label={strings.sky.simulateDay}
            options={WEEKDAYS.map((name, index) => [String(index), name])}
            value={simulation.weekday === undefined ? undefined : String(simulation.weekday)}
            onChange={(day) => setSimulation({ weekday: day === undefined ? undefined : Number(day) })}
          />
          <SimulationRow
            label={strings.sky.simulateWeather}
            options={(["clear", "cloudy", "rain", "snow"] as const).map((key) => [key, WEATHER_TEXT[key]])}
            value={simulation.weather}
            onChange={(kind) => setSimulation({ weather: kind })}
          />
          <SliderRow
            label={strings.sky.simulateTemperature}
            min={SIMULATED_MIN}
            max={SIMULATED_MAX}
            value={simulation.temperature}
            shown={weather.temperature}
            text={(temperature) => `${temperature}°`}
            onChange={(temperature) => setSimulation({ temperature })}
          />
          <SliderRow
            label={strings.sky.simulateWind}
            min={0}
            max={SIMULATED_WIND_MAX}
            value={simulation.wind}
            shown={wind ?? 0}
            text={strings.sky.hourWind}
            onChange={(speed) => setSimulation({ wind: speed })}
          />
        </div>
      </Fold>
    </div>
  );
}

/** "Rigtig" (the real one) plus each choice. */
function SimulationRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  const all: [T | undefined, string][] = [[undefined, strings.sky.real], ...options];
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-stone-700">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {all.map(([key, text]) => (
          <button
            key={key ?? "real"}
            type="button"
            onClick={() => onChange(key)}
            aria-pressed={value === key}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${
              value === key ? "bg-lilac text-night ring-lilac" : "text-stone-800 ring-[rgba(255,255,255,0.14)] hover:bg-night/60"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const clockText = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "Rigtig" or a pretend time of day on a slider, by the quarter hour. */
function TimeRow({ value, onChange }: { value: number | undefined; onChange: (value: number | undefined) => void }) {
  const real = value === undefined;
  const now = new Date();
  const shown = value ?? now.getHours() * 60 + now.getMinutes();
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-stone-700">{strings.sky.simulateTime}</legend>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(undefined)}
          aria-pressed={real}
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ring-1 ${
            real ? "bg-lilac text-night ring-lilac" : "text-stone-800 ring-[rgba(255,255,255,0.14)] hover:bg-night/60"
          }`}
        >
          {strings.sky.real}
        </button>
        <input
          type="range"
          min={0}
          max={24 * 60 - 15}
          step={15}
          value={shown}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={strings.sky.simulateTime}
          aria-valuetext={clockText(shown)}
          className={`min-w-0 flex-1 accent-lilac ${real ? "opacity-60" : ""}`}
        />
        <span className="w-12 shrink-0 text-right text-sm font-semibold text-stone-800 tabular-nums">{clockText(shown)}</span>
      </div>
    </fieldset>
  );
}

/** "Rigtig" or a pretend temperature or wind on a slider. */
function SliderRow({
  label,
  min,
  max,
  value,
  shown,
  text,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: number | undefined;
  /** The one that is used now, real or not. */
  shown: number;
  text: (value: number) => string;
  onChange: (value: number | undefined) => void;
}) {
  const real = value === undefined;
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-stone-700">{label}</legend>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(undefined)}
          aria-pressed={real}
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ring-1 ${
            real ? "bg-lilac text-night ring-lilac" : "text-stone-800 ring-[rgba(255,255,255,0.14)] hover:bg-night/60"
          }`}
        >
          {strings.sky.real}
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={Math.min(Math.max(shown, min), max)}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={label}
          aria-valuetext={text(shown)}
          className={`min-w-0 flex-1 accent-lilac ${real ? "opacity-60" : ""}`}
        />
        <span className="w-14 shrink-0 text-right text-sm font-semibold whitespace-nowrap text-stone-800 tabular-nums">{text(shown)}</span>
      </div>
    </fieldset>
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
