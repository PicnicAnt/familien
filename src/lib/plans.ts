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

/** The programme (points with a time, in the order they happen) and the tasks, open and done. */
export function splitPlan<T extends { time: string | null; isDone: boolean }>(items: T[]) {
  return {
    programme: items
      .filter((item) => item.time !== null)
      .sort((a, b) => timeRank(a.time!).localeCompare(timeRank(b.time!))),
    openTasks: items.filter((item) => item.time === null && !item.isDone),
    doneTasks: items.filter((item) => item.time === null && item.isDone),
  };
}

/** "torsdag den 31. december 2026" */
export const formatPlanDate = (date: string) => formatFullDate(new Date(`${date}T12:00:00Z`));

/** "i dag", "om 4 dage", "for 2 dage siden" */
export function planCountdown(date: string, today: string): string {
  return strings.plan.countdown(Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000));
}

/** "Køb bordbomber" is "Bordbomber" on the shopping list. */
export function shoppingText(task: string): string {
  const text = task.replace(/^(husk at )?(ind)?køb(e)?( ind)?:?\s+(?=\S)/i, "");
  return text.charAt(0).toLocaleUpperCase("da-DK") + text.slice(1);
}
