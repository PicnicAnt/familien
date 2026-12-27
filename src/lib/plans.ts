import { formatFullDate } from "@/lib/dates";
import { MAX_ITEM_LENGTH, MAX_RESERVER_NAME_LENGTH } from "@/lib/list-types";
import { strings } from "@/lib/strings";

/** Helpers for plans, shared by the server, the plan's page and its shared page. */

export const MAX_RESPONSIBLE = 12;

/** A name as it is saved: no control characters, single spaces. */
export function cleanName(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_RESERVER_NAME_LENGTH);
}

/**
 * Takes the time out of a typed point: "18:00 Middag", "18.30 middag" and "kl. 18 middag" are
 * in the programme at that time. A bare number ("2 poser is") is not a time.
 */
export function splitTime(raw: string): { text: string; time: string | null } {
  const match = /^(?:kl\.?\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)[\s:–-]+(?=\S)/i.exec(raw) ?? /^kl\.?\s*([01]?\d|2[0-3])[\s:–-]+(?=\S)/i.exec(raw);
  if (!match) return { text: raw.slice(0, MAX_ITEM_LENGTH), time: null };
  return {
    text: raw.slice(match[0].length).trim().slice(0, MAX_ITEM_LENGTH),
    time: `${match[1].padStart(2, "0")}:${match[2] ?? "00"}`,
  };
}

/** The night belongs to the evening before: 00:30 comes after 23:30, not first in the programme. */
const NIGHT_ENDS = "05:00";
const timeRank = (time: string) => (time < NIGHT_ENDS ? `1${time}` : `0${time}`);

/**
 * The programme (points with a time, in the order they happen), the tasks that belong to each of
 * its points, and the tasks by themselves, open and done. A task whose point has left the
 * programme stands by itself.
 */
export function splitPlan<T extends { id: string; time: string | null; isDone: boolean; parentId: string | null }>(items: T[]) {
  const programme = items
    .filter((item) => item.time !== null)
    .sort((a, b) => timeRank(a.time!).localeCompare(timeRank(b.time!)));
  const under = new Map<string, T[]>(programme.map((point) => [point.id, []]));
  const alone: T[] = [];
  for (const task of items) {
    if (task.time === null) (under.get(task.parentId ?? "") ?? alone).push(task);
  }
  return {
    programme,
    under,
    openTasks: alone.filter((task) => !task.isDone),
    doneTasks: alone.filter((task) => task.isDone),
  };
}

/** "torsdag den 31. december 2026" */
export const formatPlanDate = (date: string) => formatFullDate(new Date(`${date}T12:00:00Z`));

/** "i dag", "om 4 dage", "for 2 dage siden" */
export function planCountdown(date: string, today: string): string {
  return strings.plan.countdown(Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000));
}

/** Colours for people outside the family: none is close to the family's own blue, purple and pinks. */
export const FRIEND_COLORS = ["#ea580c", "#16a34a", "#ca8a04", "#0d9488", "#92400e", "#84cc16", "#06b6d4"];

/**
 * The known colours, and one for each other name. It follows from the name, so a friend keeps it
 * from plan to plan; if two would get the same, the later takes the next free one.
 */
export function withFriendColors(known: ReadonlyMap<string, string>, names: string[]): Map<string, string> {
  const colors = new Map(known);
  for (const name of names) {
    if (colors.has(name)) continue;
    const taken = new Set(colors.values());
    const start = [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 0) % FRIEND_COLORS.length;
    const inOrder = [...FRIEND_COLORS.slice(start), ...FRIEND_COLORS.slice(0, start)];
    colors.set(name, inOrder.find((color) => !taken.has(color)) ?? inOrder[0]);
  }
  return colors;
}
