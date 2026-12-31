import { categoryKey } from "@/lib/grocery-sections";
import { MAX_ITEM_LENGTH, type ListType } from "@/lib/list-types";

/**
 * Amounts in what is written on shopping and inventory lists: "Mælk 3l" and "3 l mælk" are the
 * item "Mælk" and the amount "3 l". "Evt" first or last ("evt mælk", "Mælk evt.") says it is only
 * perhaps needed, and is read out too. The text is saved as it was written; this only reads it.
 */

/** Units as they are shown, and the other ways they are written. */
const UNITS: Record<string, string[]> = {
  g: ["gr", "gram"],
  kg: ["kilo"],
  l: ["ltr", "liter"],
  dl: [],
  cl: [],
  ml: [],
  "stk.": ["stk", "styk", "stykker"],
  "pk.": ["pk"],
  pakke: [],
  pakker: [],
  pose: [],
  poser: [],
  dåse: [],
  dåser: [],
  flaske: [],
  flasker: [],
  glas: [],
  bakke: [],
  bakker: [],
  bundt: [],
  bundter: [],
  net: [],
  kasse: [],
  kasser: [],
  karton: [],
  kartoner: [],
  rulle: [],
  ruller: [],
  ramme: [],
  rammer: [],
  bæger: [],
  bægre: [],
  tube: [],
  tuber: [],
  plade: [],
  plader: [],
  skive: [],
  skiver: [],
  par: [],
};
const SHOWN_UNIT = new Map(Object.entries(UNITS).flatMap(([unit, others]) => [unit, ...others].map((form) => [form, unit])));

const NUMBER = String.raw`(?:\d+\/\d+|\d+(?:[.,]\d+)?(?:\s?[½¼¾⅓⅔])?|[½¼¾⅓⅔])`;
const COUNT = String.raw`${NUMBER}(?:\s?[-–]\s?${NUMBER})?`;
// Longest first, so "liter" isn't read as "l" and the rest.
const UNIT = [...SHOWN_UNIT.keys()]
  .sort((a, b) => b.length - a.length)
  .map((unit) => unit.replace(".", "\\."))
  .join("|");
/** "3l", "3 l", "2 x 1,5 l", "ca. 500 g" */
const MEASURE = String.raw`(?:ca\.?\s*)?(?:(\d+)\s*[x×*]\s*)?(${COUNT})\s*(${UNIT})\.?`;

const MEASURE_FIRST = new RegExp(String.raw`^${MEASURE}\s+(?=\p{L})(.+)$`, "iu");
const MEASURE_LAST = new RegExp(String.raw`^(.*?\p{L}.*?)[\s,:]+\(?${MEASURE}\)?$`, "iu");
/** "3 æbler", "2x mælk" */
const COUNT_FIRST = /^(\d{1,2})\s*(?:[x×]\s*|\s)(?=\p{L}{2})(.+)$/iu;
/** "Mælk x2", "Mælk 2x", "Æg 10" */
const COUNT_LAST = /^(.*?\p{L}.*?)[\s,:]+\(?(?:[x×]\s*)?(\d{1,2})(?:\s*[x×])?\)?$/iu;
/** "Omega 3", "Bleer str. 4": here the number is part of the name. */
const NUMBERED = /(?:^|\s)(?:str\.?|størrelse|nr\.?|no\.?|type|trin|omega|vitamin(?:\s\p{L})?)$/iu;

const MAYBE = String.raw`\(?(?:evt\.?|eventuelt)\)?`;
const MAYBE_FIRST = new RegExp(String.raw`^(?:${MAYBE}[\s,:]+|evt\.)(?=.*\p{L})(.+)$`, "iu");
const MAYBE_LAST = new RegExp(String.raw`^(.*\p{L}.*?)[\s,:]+${MAYBE}$`, "iu");

export type ItemAmount = {
  name: string;
  amount: string | null;
  /** Written with "evt": only perhaps needed. */
  maybe: boolean;
};

/** Takes "evt" off the start or end of a text. */
function splitMaybe(text: string): { text: string; maybe: boolean } {
  const first = MAYBE_FIRST.exec(text);
  if (first) return { text: capitalize(first[1]), maybe: true };
  const last = MAYBE_LAST.exec(text);
  return last ? { text: last[1], maybe: true } : { text, maybe: false };
}

/**
 * "Mælk 3l" → "Mælk" and "3 l"; "3 æbler" → "Æbler" and "3 stk."; without an amount the text as it
 * is. "Evt" may stand on either side of the amount: "evt 3 l mælk", "Mælk evt 3l".
 */
export function splitAmount(raw: string): ItemAmount {
  const outer = splitMaybe(raw.trim().replace(/\s+/g, " "));
  const { name, amount } = splitMeasure(outer.text);
  const inner = splitMaybe(name);
  return { name: inner.text, amount, maybe: outer.maybe || inner.maybe };
}

function splitMeasure(text: string): { name: string; amount: string | null } {
  const measure = (times: string | undefined, count: string, unit: string) =>
    `${times ? `${times} × ` : ""}${count} ${SHOWN_UNIT.get(unit.toLocaleLowerCase("da-DK")) ?? unit}`;

  let match = MEASURE_LAST.exec(text);
  if (match) return { name: match[1], amount: measure(match[2], match[3], match[4]) };
  match = MEASURE_FIRST.exec(text);
  if (match) return { name: capitalize(match[4]), amount: measure(match[1], match[2], match[3]) };
  match = COUNT_FIRST.exec(text);
  if (match) return { name: capitalize(match[2]), amount: `${match[1]} stk.` };
  match = COUNT_LAST.exec(text);
  if (match && !NUMBERED.test(match[1])) return { name: match[1], amount: `${match[2]} stk.` };
  return { name: text, amount: null };
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("da-DK") + text.slice(1);

/** What a grocery is known by, whatever the amount: "Mælk 3l" and "2 l mælk" are both "mælk". */
export const itemKey = (text: string) => categoryKey(splitAmount(text).name);

export const isGroceryType = (type: ListType) => type === "shopping" || type === "inventory";

/** What an item is known by on a list of this type: only groceries have amounts. */
export const listItemKey = (type: ListType, text: string) => (isGroceryType(type) ? itemKey(text) : categoryKey(text));

/** The text of an item from its parts, the way splitAmount reads it. */
export const joinItem = ({ name, amount, maybe }: ItemAmount) => [name, amount, maybe && "evt."].filter(Boolean).join(" ");

/**
 * The text of an item that is added again: it keeps its name and gets the new amount. Without a
 * new one, an open item keeps the amount it has, and one put back from the ticked items has none.
 * An open item is only still "evt" when it is added as "evt" again: otherwise it is needed.
 */
export function textAddedAgain(type: ListType, existing: { text: string; isDone: boolean }, added: string): string {
  if (!isGroceryType(type)) return existing.text;
  const before = splitAmount(existing.text);
  const now = splitAmount(added);
  const maybe = now.maybe && (existing.isDone || before.maybe);
  if (!existing.isDone && !now.amount && maybe === before.maybe) return existing.text;
  const amount = now.amount ?? (existing.isDone ? null : before.amount);
  return joinItem({ name: before.name, amount, maybe }).slice(0, MAX_ITEM_LENGTH);
}
