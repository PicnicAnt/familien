"use client";

import { useEffect, useState, useTransition } from "react";
import { Select, type SelectOption } from "@/components/select";
import { simulatedNow, useSky } from "@/components/sky";
import {
  blockAt,
  blockEmoji,
  blockLabel,
  SCHEDULE_KINDS,
  SCHEDULE_TEMPLATES,
  SUBJECT_IDS,
  SUBJECTS,
  WEEKDAYS,
  type Schedule,
  type ScheduleBlock,
  type ScheduleTemplateId,
} from "@/lib/schedule";
import { strings } from "@/lib/strings";
import { saveSchedule } from "./actions";

const t = strings.family;

/** One choice for what a block is: a kind, or a lesson in a subject ("lesson:dansk"). */
type What = "work" | "car" | "bus" | "kindergarten" | "break" | "sfo" | "swimming" | "sleep" | `lesson:${string}`;

const emoji = (value: string) => (
  <span aria-hidden className="w-5 text-center text-base leading-none">
    {value}
  </span>
);

const WHAT_OPTIONS: SelectOption<What>[] = [
  ...(["work", "car", "bus", "kindergarten", "sfo", "break", "swimming", "sleep"] as const).map((kind) => ({
    value: kind,
    label: SCHEDULE_KINDS[kind].label,
    icon: emoji(SCHEDULE_KINDS[kind].emoji),
  })),
  ...SUBJECT_IDS.map((subject) => ({
    value: `lesson:${subject}` as What,
    label: SUBJECTS[subject].label,
    icon: emoji(SUBJECTS[subject].emoji),
  })),
];

const whatOf = (block: ScheduleBlock): What =>
  block.kind === "lesson" ? `lesson:${block.subject ?? "dansk"}` : (block.kind as What);

function withWhat(block: ScheduleBlock, what: What): ScheduleBlock {
  if (what.startsWith("lesson:")) return { ...block, kind: "lesson", subject: what.slice(7) as ScheduleBlock["subject"] };
  return { ...block, kind: what as ScheduleBlock["kind"], subject: null };
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (total: number) => {
  const clamped = Math.min(Math.max(total, 0), 23 * 60 + 59);
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
};
const sorted = (day: ScheduleBlock[]) => [...day].sort((a, b) => a.start.localeCompare(b.start));
const valid = (schedule: Schedule) => schedule.every((day) => day.every((block) => block.start < block.end));

/**
 * A member's week: pick a day, and list what is on from when to when. What is on decides what
 * they do on the grass. Saved by itself a moment after the last change.
 */
export function ScheduleEditor({ memberId, initial }: { memberId: string; initial: Schedule }) {
  const [schedule, setSchedule] = useState(initial);
  const [saved, setSaved] = useState(initial);
  // Today's day to start with.
  const [day, setDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [failed, setFailed] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const [now, setNow] = useState<{ day: number; block: ScheduleBlock | null } | null>(null);

  // What is on now (in the browser: the phone's time, or the pretend one from the weather pill).
  const { simulation } = useSky();
  useEffect(() => {
    const update = () => {
      const date = simulatedNow(simulation);
      setNow({ day: (date.getDay() + 6) % 7, block: blockAt(schedule, date) });
    };
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, [schedule, simulation]);

  const isDirty = JSON.stringify(schedule) !== JSON.stringify(saved);
  const isValid = valid(schedule);
  useEffect(() => {
    if (!isDirty || !isValid) return;
    const timer = setTimeout(() => {
      const snapshot = schedule;
      startSaving(async () => {
        try {
          await saveSchedule(memberId, snapshot);
          setSaved(snapshot);
          setFailed(false);
        } catch {
          setFailed(true);
        }
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [schedule, isDirty, isValid, memberId]);

  const blocks = schedule[day];
  const setBlocks = (next: ScheduleBlock[]) => setSchedule(schedule.map((entry, index) => (index === day ? next : entry)));
  const change = (index: number, block: ScheduleBlock) => setBlocks(blocks.map((entry, at) => (at === index ? block : entry)));

  function add() {
    const last = sorted(blocks).at(-1);
    const start = last ? last.end : "08:00";
    const end = clock(minutes(start) + 45);
    if (start >= end) return;
    const kind: ScheduleBlock = last ? { ...last, start, end } : { start, end, kind: "work", subject: null };
    setBlocks([...blocks, kind]);
  }

  function applyTemplate(id: ScheduleTemplateId) {
    if (schedule.some((entry) => entry.length > 0) && !window.confirm(t.scheduleReplace)) return;
    setSchedule(SCHEDULE_TEMPLATES[id].schedule.map((entry) => entry.map((block) => ({ ...block }))));
  }

  function copyToWeekdays() {
    setSchedule(schedule.map((entry, index) => (index < 5 ? blocks.map((block) => ({ ...block })) : entry)));
  }

  const status = failed ? t.saveFailed : isSaving || (isDirty && isValid) ? t.saving : !isValid ? t.scheduleInvalid : null;

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">{t.scheduleHint}</p>

      {now && (
        <p className="text-sm">
          <span className="text-stone-500">{t.scheduleNow} </span>
          <span className="font-medium text-stone-900">
            {now.block ? `${blockEmoji(now.block)} ${blockLabel(now.block)} (til ${now.block.end})` : t.scheduleFree}
          </span>
        </p>
      )}

      {/* The days of the week, today's marked with a dot. */}
      <div role="tablist" aria-label={t.schedule} className="flex gap-1">
        {WEEKDAYS.map((name, index) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={day === index}
            onClick={() => setDay(index)}
            className={`relative min-h-10 flex-1 rounded-lg text-sm font-medium ${
              day === index ? "bg-lilac text-night" : "text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100/50"
            }`}
          >
            {name}
            {schedule[index].length > 0 && day !== index && (
              <span aria-hidden className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-lilac" />
            )}
          </button>
        ))}
      </div>

      {blocks.length === 0 ? (
        <p className="py-2 text-sm text-stone-500">{t.scheduleEmpty}</p>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-300">
          {blocks.map((block, index) => (
            <li key={index} className="space-y-2 p-2.5">
              <div className="flex items-center gap-2">
                <Select<What>
                  value={whatOf(block)}
                  onChange={(what) => change(index, withWhat(block, what))}
                  options={WHAT_OPTIONS}
                  aria-label={t.scheduleWhat}
                  compact
                  className="min-h-10 min-w-0 flex-1 rounded-lg py-2 pr-2 pl-2.5 text-sm ring-1 ring-stone-200"
                />
                <button
                  type="button"
                  onClick={() => setBlocks(blocks.filter((_, at) => at !== index))}
                  aria-label={t.scheduleRemove(blockLabel(block))}
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100/50 hover:text-stone-900"
                >
                  <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
                    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <input
                  type="time"
                  value={block.start}
                  onChange={(event) => event.target.value && change(index, { ...block, start: event.target.value })}
                  aria-label={t.scheduleStart}
                  aria-invalid={block.start >= block.end}
                  className="min-h-10 rounded-lg border border-stone-300 px-2 tabular-nums aria-invalid:border-amber-600"
                />
                <span aria-hidden className="text-stone-500">–</span>
                <input
                  type="time"
                  value={block.end}
                  onChange={(event) => event.target.value && change(index, { ...block, end: event.target.value })}
                  aria-label={t.scheduleEnd}
                  aria-invalid={block.start >= block.end}
                  className="min-h-10 rounded-lg border border-stone-300 px-2 tabular-nums aria-invalid:border-amber-600"
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={add} className="min-h-10 rounded-lg bg-lilac px-3 text-sm font-semibold text-night hover:bg-lilac/90">
          {t.scheduleAdd}
        </button>
        {day < 5 && blocks.length > 0 && (
          <button type="button" onClick={copyToWeekdays} className="min-h-10 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100/50">
            {t.scheduleCopy}
          </button>
        )}
        <span aria-live="polite" className={`ml-auto text-xs ${failed || !isValid ? "text-amber-700" : "text-stone-500"}`}>
          {status}
        </span>
      </div>

      {/* A usual week to start from. */}
      <div>
        <p className="text-xs font-medium text-stone-500">{t.scheduleTemplates}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(Object.keys(SCHEDULE_TEMPLATES) as ScheduleTemplateId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => applyTemplate(id)}
              className="min-h-9 rounded-full px-3 text-sm text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100/50"
            >
              {SCHEDULE_TEMPLATES[id].label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
