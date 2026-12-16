/**
 * How family members look on the grass at the bottom of the screen
 * (src/components/meadow.tsx). Some looks are always on; the ones with `when` only show
 * in that weather (an umbrella in the rain, sunglasses in the sun).
 */

export type LookCondition = "rain" | "sun" | "cold";

type Look = { label: string; emoji: string; when?: LookCondition };

export const LOOKS = {
  blond: { label: "Lyst hår", emoji: "👱" },
  brown: { label: "Brunt hår", emoji: "🟫" },
  dark: { label: "Mørkt hår", emoji: "⬛" },
  red: { label: "Rødt hår", emoji: "🟧" },
  long: { label: "Langt hår", emoji: "💇" },
  beard: { label: "Skæg", emoji: "🧔" },
  glasses: { label: "Briller", emoji: "👓" },
  cap: { label: "Kasket", emoji: "🧢" },
  bow: { label: "Sløjfe i håret", emoji: "🎀" },
  umbrella: { label: "Paraply", emoji: "☂️", when: "rain" },
  sunglasses: { label: "Solbriller", emoji: "🕶️", when: "sun" },
  sunhat: { label: "Solhat", emoji: "👒", when: "sun" },
  beanie: { label: "Hue og halstørklæde", emoji: "🧣", when: "cold" },
} as const satisfies Record<string, Look>;

export type LookId = keyof typeof LOOKS;

export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

export const LOOK_CONDITIONS: Record<LookCondition, string> = {
  rain: "når det regner",
  sun: "når solen skinner",
  cold: "når det sner eller fryser",
};

export function isLookId(value: string): value is LookId {
  return value in LOOKS;
}

/** Hair colours: the first one picked wins. */
export const HAIR_COLORS: Partial<Record<LookId, string>> = {
  blond: "#e9c46a",
  brown: "#7a4a2a",
  dark: "#2a2028",
  red: "#c8552a",
};

/** The weather a look shows in, or undefined when it always shows. */
export function lookCondition(id: LookId): LookCondition | undefined {
  const look: Look = LOOKS[id];
  return look.when;
}
