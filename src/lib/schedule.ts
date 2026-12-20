import { z } from "zod";
import type { ActivityId } from "@/lib/activities";

/*
 * Each family member's week: work, kindergarten, school lessons, breaks and SFO, from one time
 * to another. What is on right now decides what they do on the grass (src/components/meadow.tsx);
 * outside it they do their own activities, as before.
 */

/** What a block of the day is, and what they do on the grass meanwhile. */
export const SCHEDULE_KINDS = {
  work: { label: "Arbejde", emoji: "💼", activities: ["computer", "coffee"] },
  car: { label: "Kører bil", emoji: "🚗", activities: ["car"] },
  bus: { label: "Kører bus", emoji: "🚌", activities: ["bus"] },
  sleep: { label: "Sover", emoji: "😴", activities: ["sleep"] },
  swimming: { label: "Svømning (fritid)", emoji: "🏊", activities: ["swim"] },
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
  svoemning: { label: "Svømning", emoji: "🏊", activities: ["swim"] },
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

/**
 * The block going on at this moment, if any. A block can't run past midnight: sleep from 20 to 7
 * is 20:00–23:59 one day and 00:00–07:00 the next, so 23:59 as the end takes in the last minute.
 */
export function blockAt(schedule: Schedule, date: Date): ScheduleBlock | null {
  const now = clock(date);
  return (
    schedule[weekday(date)]?.find((block) => block.start <= now && (now < block.end || block.end === "23:59")) ?? null
  );
}

/**
 * What the figure shows over their head while a block is on: money at work, letters at school
 * (breaks too), hearts in kindergarten. Null: nothing.
 */
export type SchedulePlace = "work" | "school" | "kindergarten";
export function placeOf(block: ScheduleBlock | null): SchedulePlace | null {
  if (!block) return null;
  if (block.kind === "work") return "work";
  if (block.kind === "lesson" || block.kind === "break") return "school";
  if (block.kind === "kindergarten") return "kindergarten";
  return null;
}

/** How sure the figure is to do the block's activity rather than walk about (sleeping and driving: always). */
export function blockFocus(block: ScheduleBlock): number {
  if (block.kind === "sleep" || block.kind === "car" || block.kind === "bus" || block.kind === "swimming") return 1;
  return block.kind === "work" || block.kind === "lesson" ? 0.9 : 0.7;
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

/** Every day, each day's blocks plus the day's sleep, in order. */
const withSleep = (schedule: Schedule, sleep: (day: number) => ScheduleBlock[]): Schedule =>
  schedule.map((blocks, day) => [...blocks, ...sleep(day)].sort((a, b) => a.start.localeCompare(b.start)));

const sleepBlock = (start: string, end: string): ScheduleBlock => ({ start, end, kind: "sleep", subject: null });

/** Children sleep from 20 to 7, every day. */
export const childSleep = (): ScheduleBlock[] => [sleepBlock("00:00", "07:00"), sleepBlock("20:00", "23:59")];

/** Grown-ups from 22 to 6 on weekdays, from 23 to 7 at the weekend (Friday and Saturday night). */
export const adultSleep = (day: number): ScheduleBlock[] => [
  sleepBlock("00:00", day >= 5 ? "07:00" : "06:00"),
  sleepBlock(day === 4 || day === 5 ? "23:00" : "22:00", "23:59"),
];

/** Work from 8 to 16, with half an hour in the car or on the bus before and after. */
const workDay = (by: "car" | "bus"): ScheduleBlock[] => [
  { start: "07:30", end: "08:00", kind: by, subject: null },
  { start: "08:00", end: "16:00", kind: "work", subject: null },
  { start: "16:00", end: "16:30", kind: by, subject: null },
];

export const SCHEDULE_TEMPLATES = {
  workCar: {
    label: "Arbejde, bil",
    schedule: withSleep(weekdays(() => workDay("car")), adultSleep),
  },
  workBus: {
    label: "Arbejde, bus",
    schedule: withSleep(weekdays(() => workDay("bus")), adultSleep),
  },
  kindergarten: {
    label: "Børnehave 8–15",
    schedule: withSleep(weekdays(() => [{ start: "08:00", end: "15:00", kind: "kindergarten", subject: null }]), childSleep),
  },
  class0: {
    label: "0. klasse",
    schedule: withSleep(weekdays((day) => {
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
    }), childSleep),
  },
  /** Birka's own week in 5. klasse, from the timetable on her wall. */
  class5: {
    label: "5. klasse",
    schedule: withSleep(weekdays((day) => {
      const subjects: SubjectId[][] = [
        ["dansk", "dansk", "haandvaerk", "haandvaerk", "svoemning", "svoemning"],
        ["matematik", "matematik", "kristendom", "kristendom", "engelsk", "engelsk"],
        ["natur", "natur", "dansk", "matematik", "historie", "historie"],
        ["dansk", "dansk", "engelsk", "engelsk", "madkundskab", "madkundskab"],
        ["musik", "musik", "dansk", "dansk", "matematik", "matematik"],
      ];
      // Swimming on Tuesday evenings, after school.
      const evening: ScheduleBlock[] = day === 1 ? [{ start: "18:00", end: "19:00", kind: "swimming", subject: null }] : [];
      return [...schoolDay(LESSONS, BREAKS, subjects[day]), ...evening];
    }), childSleep),
  },
} as const satisfies Record<string, { label: string; schedule: Schedule }>;

export type ScheduleTemplateId = keyof typeof SCHEDULE_TEMPLATES;
