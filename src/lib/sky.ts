/** The sky behind the app: its colours by time of day, and the weather drawn on it. */

export type SkyPhase = "morning" | "day" | "evening" | "night";
export type WeatherKind = "clear" | "cloudy" | "rain" | "snow";
export type Weather = { kind: WeatherKind; temperature: number; place: string | null };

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
  day: {
    top: "#24557f",
    mid: "#173a63",
    base: "#0f1f3d",
    sun: { left: "calc(100% - 88px)", top: 72, color: "#ffe08a", glow: "rgba(255,224,138,0.35)" },
    cloud: "#3d6690",
  },
  evening: {
    top: "#5a2a5c",
    mid: "#2e1c4c",
    base: "#120f2c",
    sun: { left: "calc(100% - 84px)", top: 176, color: "#ff8a6b", glow: "rgba(255,120,100,0.35)" },
    cloud: "#4c3466",
  },
  night: { top: "#0d1830", mid: "#0d1830", base: "#0d1830", sun: null, cloud: "#26365a" },
};

/** WMO weather codes (as used by Open-Meteo) to what the sky shows. */
export function weatherKind(code: number): WeatherKind {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return "rain";
  if (code >= 2) return "cloudy";
  return "clear";
}
