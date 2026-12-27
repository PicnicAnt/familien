/** Shapes shared between the server and the client list UI (plain JSON, no Dates). */

export type ListType = "shopping" | "todo" | "wishlist" | "inventory" | "plan";
/** The icon (from list-icons) shown with each type when a new list is made. */
export const LIST_TYPE_ICON: Record<ListType, string> = { shopping: "basket", todo: "check", wishlist: "gift", inventory: "box", plan: "flag" };

export type ListItemDto = {
  id: string;
  text: string;
  /** Set by auto-sort (or from earlier sorts) when a fitting emoji exists. */
  emoji: string | null;
  isDone: boolean;
  sortOrder: number;
  /** Wish lists: where it can be bought. */
  link: string | null;
  /** Whether the link's shop has the e-mærke; null until it is looked up. */
  linkCertified: boolean | null;
  /** The shop's stars from customers at e-mærket, when it collects them there, and its certificate page. */
  linkRating: number | null;
  linkReviews: string | null;
  /** The price at that shop (øre) and the price comparison page it is from, when "Find side" found one. */
  linkPriceOre: number | null;
  linkPriceSource: string | null;
  /** Wish lists: who reserved it on the shared link. Always loaded; shown only on "Reservationer". */
  reservation: ReservationDto | null;
  /** Plans: "18:00" (part of the programme), or null (a task). */
  time: string | null;
  /** Plans: a few more words about it. */
  note: string | null;
  /** Plans: the point in the programme this task belongs to, or null when it stands by itself. */
  parentId: string | null;
  /** Plans: the names of those who do it. */
  responsible: string[];
  /** Plans: it is on the shopping list too. */
  onShoppingList: boolean;
};

/** A reservation on a wish list, made on its shared link: the name and when ("16. dec. 14.05"). */
export type ReservationDto = { name: string; when: string };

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
/** A plan point's description. */
export const MAX_NOTE_LENGTH = 500;
export const MAX_LIST_NAME_LENGTH = 60;
export const MAX_RESERVER_NAME_LENGTH = 40;
/** Shops' links with tracking codes can be long. */
export const MAX_LINK_LENGTH = 2000;
/** What the field for a new wish takes: its text and a link. */
export const MAX_WISH_LENGTH = MAX_ITEM_LENGTH + 1 + MAX_LINK_LENGTH;
/**
 * "Tag billede": the photo is scaled down in the browser to a JPEG of at most this many
 * base64 characters (about 650 kB), under the 1 MB limit for a server action's request.
 */
export const MAX_PHOTO_BASE64 = 900_000;

/**
 * An http(s) link from what was typed ("saxo.com/bog" gets https://), normalised,
 * or null if it isn't one.
 */
export function parseLink(raw: string): string | null {
  // Pasted text around a link ("Se her: https://…") is fine: the link is taken out of it.
  const value = (/https?:\/\/\S+/i.exec(raw)?.[0] ?? raw).trim();
  if (!value || /\s/.test(value) || value.length > MAX_LINK_LENGTH) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url.href.length <= MAX_LINK_LENGTH ? url.href : null;
  } catch {
    return null;
  }
}

/** "https://www.saxo.com/dk/bog" → "saxo.com". */
export function linkDomain(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

/** Danish price comparison sites "Find side" reads prices from. */
const COMPARISON_SITES = /(^|\.)(prisjagt\.dk|pricerunner\.dk|pricerunner\.com)$/i;

/** Whether a link is to a shop, and not to a price comparison (which has no e-mærke or reviews to show). */
export const isShopLink = (link: string) => !COMPARISON_SITES.test(linkDomain(link));

/** The shop's reviews on Trustpilot. Only linked to: the app never reads them itself. */
export const trustpilotUrl = (link: string) => `https://dk.trustpilot.com/review/${encodeURIComponent(linkDomain(link))}`;

/** Takes a link out of an added wish: "Lego https://lego.com/x" → "Lego" and the link. */
export function splitLink(raw: string): { text: string; link: string | null } {
  const match = /https?:\/\/\S+/i.exec(raw);
  const link = match ? parseLink(match[0]) : null;
  if (!match || !link) return { text: raw.slice(0, MAX_ITEM_LENGTH), link: null };
  const text = (raw.slice(0, match.index) + raw.slice(match.index + match[0].length)).replace(/\s+/g, " ").trim();
  return { text: (text || linkDomain(link)).slice(0, MAX_ITEM_LENGTH), link };
}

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

/** Splits pasted text into one item per non-empty line, each of at most `max` characters. */
export function splitItemText(raw: string, max = MAX_ITEM_LENGTH): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean)
    .map((line) => line.slice(0, max));
}

/** How many items each shopping list shows on the overview. */
export const SHOPPING_PREVIEW = 4;
/** How many open tasks each plan shows there. */
export const PLAN_PREVIEW = 4;
