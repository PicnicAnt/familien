/**
 * What family members can do on the grass at the bottom of the screen
 * (src/components/meadow.tsx). Each member picks theirs on the family page; walking and
 * standing still everyone does anyway.
 */

export const ACTIVITIES = {
  swing: { label: "Gynge", emoji: "🪢" },
  football: { label: "Spille fodbold", emoji: "⚽" },
  computer: { label: "Spille computer", emoji: "💻" },
  phone: { label: "Kigge på telefon", emoji: "📱" },
  reading: { label: "Læse en bog", emoji: "📖" },
  jumprope: { label: "Sjippe", emoji: "🤸" },
  kite: { label: "Flyve med drage", emoji: "🪁" },
  bike: { label: "Cykle", emoji: "🚲" },
  dog: { label: "Gå tur med hunden", emoji: "🐕" },
  dance: { label: "Danse", emoji: "💃" },
  guitar: { label: "Spille guitar", emoji: "🎸" },
  bubbles: { label: "Puste sæbebobler", emoji: "🫧" },
  icecream: { label: "Spise is", emoji: "🍦" },
  sleep: { label: "Sove i græsset", emoji: "😴" },
  coffee: { label: "Drikke kaffe", emoji: "☕" },
  car: { label: "Køre bil", emoji: "🚗" },
  bus: { label: "Køre bus", emoji: "🚌" },
  swim: { label: "Svømme", emoji: "🏊" },
} as const;

export type ActivityId = keyof typeof ACTIVITIES;

export const ACTIVITY_IDS = Object.keys(ACTIVITIES) as ActivityId[];

export function isActivityId(value: string): value is ActivityId {
  return value in ACTIVITIES;
}
