import { z } from "zod";
import type { ActivityId } from "@/lib/activities";

/*
 * Each family member's week: work, kindergarten, school lessons, breaks and SFO, from one time
 * to another. What is on right now decides what they do on the grass (src/components/meadow.tsx);
 * outside it they do their own activities, as before.
 */

/** What a block of the day is, and what they do on the grass meanwhile. */
export const SCHEDULE_KINDS = {
  work: { label: "Arbejde", emoji: "💼", activities: ["computer", "phone"] },
  kindergarten: { label: "Børnehave", emoji: "🧸", activities: ["swing", "bubbles", "jumprope", "dance", "football"] },
  lesson: { label: "Skoletime", emoji: "🏫", activities: ["reading"] },
  break: { label: "Frikvarter", emoji: "🔔", activities: ["football", "jumprope", "swing", "kite"] },
  sfo: { label: "SFO", emoji: "🛝", activities: ["football", "swing", "jumprope", "bike", "computer"] },
} as const satisfies Record<string, { label: string; emoji: string; activities: ActivityId[] }>;

export type ScheduleKind = keyof typeof SCHEDULE_KINDS;
export const SCHEDULE_KIND_IDS = Object.keys(SCHEDULE_KINDS) as ScheduleKind[];

/** A lesson's subject decides what they do in it. */
export const SUBJECTS = {
  dansk: { label: "Dansk", emoji: "📖", activities: ["reading"] },
  matematik: { label: "Matematik", emoji: "🔢", activities: ["computer", "reading"] },
  engelsk: { label: "Engelsk", emoji: "🇬🇧", activities: ["reading", "computer"] },
  tysk: { label: "Tysk", emoji: "🇩🇪", activities: ["reading"] },
  natur: { label: "Natur/teknologi", emoji: "🔬", activities: ["kite", "bubbles"] },
  historie: { label: "Historie", emoji: "🏰", activities: ["reading"] },
  kristendom: { label: "Kristendom", emoji: "⛪", activities: ["reading"] },
  idraet: { label: "Idræt", emoji: "⚽", activities: ["football", "jumprope", "bike"] },
  svoemning: { label: "Svømning", emoji: "🏊", activities: ["bubbles"] },
  musik: { label: "Musik", emoji: "🎵", activities: ["guitar", "dance"] },
  billedkunst: { label: "Billedkunst", emoji: "🎨", activities: ["reading", "bubbles"] },
  haandvaerk: { label: "Håndværk og design", emoji: "🪚", activities: ["reading"] },
  madkundskab: { label: "Madkundskab", emoji: "🍳", activities: ["icecream"] },
  klassenstid: { label: "Klassens tid", emoji: "🗣️", activities: ["reading", "dance"] },
} as const satisfies Record<string, { label: string; emoji: string; activities: ActivityId[] }>;

export type SubjectId = keyof typeof SUBJECTS;
export const SUBJECT_IDS = Object.keys(SUBJECTS) as SubjectId[];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduleBlock = z
  .object({
    start: z.string().regex(TIME),
    end: z.string().regex(TIME),
    kind: z.enum(SCHEDULE_KIND_IDS),
    subject: z.enum(SUBJECT_IDS).nullable().optional(),
  })
  .refine((block) => block.start < block.end, "Slut skal være efter start");

/** Monday first: seven days, each a list of blocks. */
export const scheduleSchema = z.array(z.array(scheduleBlock).max(24)).length(7);

export type ScheduleBlock = z.infer<typeof scheduleBlock>;
export type Schedule = ScheduleBlock[][];

export const WEEKDAYS = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"] as const;

/** A schedule from what is stored: anything unreadable is left out, and missing days are empty. */
export function readSchedule(value: unknown): Schedule {
  const days = Array.isArray(value) ? value : [];
  return Array.from({ length: 7 }, (_, index) => {
    const day = Array.isArray(days[index]) ? days[index] : [];
    return day
      .map((block: unknown) => scheduleBlock.safeParse(block))
      .filter((result) => result.success)
      .map((result) => result.data)
      .sort((a, b) => a.start.localeCompare(b.start));
  });
}

/** Monday = 0 … Sunday = 6. */
function weekday(date: Date) {
  return (date.getDay() + 6) % 7;
}

const clock = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

/** The block going on at this moment, if any. */
export function blockAt(schedule: Schedule, date: Date): ScheduleBlock | null {
  const now = clock(date);
  return schedule[weekday(date)]?.find((block) => block.start <= now && now < block.end) ?? null;
}

/** What they do on the grass during a block: the subject's activities in a lesson, else the kind's. */
export function blockActivities(block: ScheduleBlock): readonly ActivityId[] {
  if (block.kind === "lesson" && block.subject) return SUBJECTS[block.subject].activities;
  return SCHEDULE_KINDS[block.kind].activities;
}

/** Every activity a schedule may call for: the figure must carry their props. */
export function scheduleActivities(schedule: Schedule): ActivityId[] {
  return [...new Set(schedule.flat().flatMap((block) => [...blockActivities(block)]))];
}

/** How a block reads: "Matematik", "Frikvarter", "Arbejde". */
export function blockLabel(block: ScheduleBlock) {
  if (block.kind === "lesson" && block.subject) return SUBJECTS[block.subject].label;
  return SCHEDULE_KINDS[block.kind].label;
}

export function blockEmoji(block: ScheduleBlock) {
  if (block.kind === "lesson" && block.subject) return SUBJECTS[block.subject].emoji;
  return SCHEDULE_KINDS[block.kind].emoji;
}

/* Templates: a usual week to start from, filled in with one tap and then adjusted. */

const weekdays = (day: (index: number) => ScheduleBlock[]): Schedule =>
  Array.from({ length: 7 }, (_, index) => (index < 5 ? day(index) : []));

/** The times of a school day: lessons of 45 minutes, breaks between. */
function schoolDay(lessons: [string, string][], breaks: [string, string][], subjects: SubjectId[]): ScheduleBlock[] {
  return [
    ...lessons.slice(0, subjects.length).map(([start, end], index) => ({ start, end, kind: "lesson" as const, subject: subjects[index] })),
    ...breaks
      .filter(([start]) => start < lessons[subjects.length - 1][1])
      .map(([start, end]) => ({ start, end, kind: "break" as const, subject: null })),
  ].sort((a, b) => a.start.localeCompare(b.start));
}

const LESSONS: [string, string][] = [
  ["08:00", "08:45"],
  ["08:45", "09:30"],
  ["10:00", "10:45"],
  ["10:45", "11:30"],
  ["12:00", "12:45"],
  ["12:45", "13:30"],
  ["13:30", "14:15"],
];
const BREAKS: [string, string][] = [
  ["09:30", "10:00"],
  ["11:30", "12:00"],
];

export const SCHEDULE_TEMPLATES = {
  work: {
    label: "Arbejde 8–16",
    schedule: weekdays(() => [{ start: "08:00", end: "16:00", kind: "work", subject: null }]),
  },
  kindergarten: {
    label: "Børnehave 8–15",
    schedule: weekdays(() => [{ start: "08:00", end: "15:00", kind: "kindergarten", subject: null }]),
  },
  class0: {
    label: "0. klasse",
    schedule: weekdays((day) => {
      const subjects: SubjectId[][] = [
        ["dansk", "dansk", "matematik", "idraet"],
        ["dansk", "matematik", "musik", "natur"],
        ["dansk", "dansk", "billedkunst", "idraet"],
        ["matematik", "dansk", "natur", "musik"],
        ["dansk", "matematik", "billedkunst", "klassenstid"],
      ];
      return [
        ...schoolDay(LESSONS, BREAKS, subjects[day]),
        { start: "11:30", end: "16:00", kind: "sfo", subject: null },
      ];
    }),
  },
  /** Birka's own week in 5. klasse, from the timetable on her wall. */
  class5: {
    label: "5. klasse",
    schedule: weekdays((day) => {
      const subjects: SubjectId[][] = [
        ["dansk", "dansk", "haandvaerk", "haandvaerk", "svoemning", "svoemning"],
        ["matematik", "matematik", "kristendom", "kristendom", "engelsk", "engelsk"],
        ["natur", "natur", "dansk", "matematik", "historie", "historie"],
        ["dansk", "dansk", "engelsk", "engelsk", "madkundskab", "madkundskab"],
        ["musik", "musik", "dansk", "dansk", "matematik", "matematik"],
      ];
      return schoolDay(LESSONS, BREAKS, subjects[day]);
    }),
  },
} as const satisfies Record<string, { label: string; schedule: Schedule }>;

export type ScheduleTemplateId = keyof typeof SCHEDULE_TEMPLATES;
