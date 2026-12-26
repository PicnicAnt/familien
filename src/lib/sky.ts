/** The sky behind the app: its colours by time of day, and the weather drawn on it. */

export type SkyPhase = "morning" | "day" | "evening" | "night";
export type WeatherKind = "clear" | "cloudy" | "rain" | "snow";
export type Weather = { kind: WeatherKind; temperature: number; place: string | null };

/** One hour of the forecast. */
export type ForecastHour = {
  /** Local time on the hour, "2026-12-24T09:00". */
  time: string;
  kind: WeatherKind;
  /** With its decimal, so a curve of it is smooth; round it to show it. */
  temperature: number;
  /** Whether the sun is up. */
  light: boolean;
  /** Rain or melted snow in the hour from `time`, in mm. */
  wet: number;
  /** m/s */
  wind: number;
};

/** A part of a day in the forecast, summed up from its hours. */
export type ForecastPart = { kind: WeatherKind; light: boolean; low: number; high: number; wet: number; wind: number };

/** From this many mm in all, a part of the day counts as wet, however few its wet hours. */
const WET_PART = 0.5;

export function summarizeHours(hours: ForecastHour[]): ForecastPart | null {
  if (hours.length === 0) return null;
  const wet = hours.reduce((sum, hour) => sum + hour.wet, 0);
  const count = (kind: WeatherKind) => hours.filter((hour) => hour.kind === kind).length;
  const mostly = (kinds: WeatherKind[]) => kinds.reduce((best, kind) => (count(kind) > count(best) ? kind : best));
  const hasWet = count("rain") + count("snow") > 0;
  return {
    kind: wet >= WET_PART && hasWet ? mostly(["rain", "snow"]) : mostly(["cloudy", "clear", "rain", "snow"]),
    light: hours.filter((hour) => hour.light).length * 2 >= hours.length,
    low: Math.round(Math.min(...hours.map((hour) => hour.temperature))),
    high: Math.round(Math.max(...hours.map((hour) => hour.temperature))),
    wet,
    wind: Math.max(...hours.map((hour) => hour.wind)),
  };
}

export type WindStrength = "light" | "moderate" | "fresh" | "strong" | "gale";

/** How hard it blows, by the usual limits for m/s (Beaufort 0–3, 4, 5, 6 and 7 up). */
export function windStrength(speed: number): WindStrength {
  if (speed >= 14) return "gale";
  if (speed >= 11) return "strong";
  if (speed >= 8) return "fresh";
  if (speed >= 5) return "moderate";
  return "light";
}

/** Aabybro: used for the weather when the phone doesn't share its location. */
export const HOME = { latitude: 57.162, longitude: 9.731, name: "Aabybro" };

export function phaseForHour(hour: number): SkyPhase {
  if (hour >= 5 && hour < 10) return "morning";
  if (hour >= 10 && hour < 17) return "day";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

type Sky = {
  /** Gradient from the top of the screen down into `base`. */
  top: string;
  mid: string;
  base: string;
  sun: { left: string; top: number; color: string; glow: string } | null;
  cloud: string;
};

export const SKIES: Record<SkyPhase, Sky> = {
  morning: {
    top: "#4a3a6e",
    mid: "#2a2a55",
    base: "#121a38",
    sun: { left: "calc(100% - 96px)", top: 150, color: "#ffb86b", glow: "rgba(255,170,100,0.35)" },
    cloud: "#5d4f7e",
  },
  // Clearly lighter than the other phases, while light text still reads on it.
  day: {
    top: "#3f7fbf",
    mid: "#2a5f99",
    base: "#16294f",
    sun: { left: "calc(100% - 88px)", top: 72, color: "#fff0a8", glow: "rgba(255,236,150,0.45)" },
    cloud: "#7aa6d6",
  },
  evening: {
    top: "#5a2a5c",
    mid: "#2e1c4c",
    base: "#120f2c",
    sun: { left: "calc(100% - 84px)", top: 176, color: "#ff8a6b", glow: "rgba(255,120,100,0.35)" },
    cloud: "#4c3466",
  },
  night: { top: "#1a1d4e", mid: "#111a3d", base: "#0d1830", sun: null, cloud: "#26365a" },
};

/** WMO weather codes (as used by Open-Meteo) to what the sky shows. */
export function weatherKind(code: number): WeatherKind {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return "rain";
  if (code >= 2) return "cloudy";
  return "clear";
}
