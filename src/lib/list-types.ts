/** Shapes shared between the server and the client list UI (plain JSON, no Dates). */

export type ListType = "shopping" | "todo" | "wishlist";

export type ListItemDto = {
  id: string;
  text: string;
  /** Set by auto-sort (or from earlier sorts) when a fitting emoji exists. */
  emoji: string | null;
  isDone: boolean;
  sortOrder: number;
};

/**
 * A reservation on a wish list, made on its shared link. Only fetched when "Vis reservationer"
 * is tapped, so the family doesn't see them by accident.
 */
export type ReservationDto = { itemId: string; name: string; when: string };

/** An item ticked off on this list before, offered as autocomplete. */
export type SuggestionDto = {
  key: string;
  text: string;
  emoji: string | null;
  timesCompleted: number;
  /** Distinct days it was ticked off (Copenhagen time). */
  daysTicked: number;
  /** Ticked off today already, so another tick today doesn't count. */
  tickedToday: boolean;
};

export const MAX_ITEM_LENGTH = 200;
export const MAX_LIST_NAME_LENGTH = 60;
export const MAX_RESERVER_NAME_LENGTH = 40;

/**
 * UUID v4 that also works on plain http:// LAN addresses, where
 * crypto.randomUUID() is unavailable (it needs a secure context).
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Splits pasted text into one item per non-empty line. */
export function splitItemText(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean)
    .map((line) => line.slice(0, MAX_ITEM_LENGTH));
}
