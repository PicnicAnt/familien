"use client";

import {
  useCallback,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/avatar";
import { MAX_HEIGHT_CM, MIN_HEIGHT_CM } from "@/lib/family-limits";
import { MultiSelect } from "@/components/multi-select";
import { ACTIVITIES, ACTIVITY_IDS, type ActivityId } from "@/lib/activities";
import {
  LOOK_CONDITIONS,
  LOOK_IDS,
  LOOKS,
  lookCondition,
  type LookId,
} from "@/lib/looks";
import { strings } from "@/lib/strings";
import { saveMember } from "./actions";
import { ScheduleEditor } from "./schedule-editor";
import type { Schedule } from "@/lib/schedule";
import { Fold, useAccordion } from "@/components/fold";

type Member = {
  id: string;
  name: string;
  color: string;
  foodAvoids: string;
  foodLikes: string;
  favoriteDishes: string;
  activities: ActivityId[];
  looks: LookId[];
  heightCm: number | null;
  schedule: Schedule;
};

/** Colours to pick from with one tap; any other through the colour picker. */
const COLORS = [
  "#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed",
  "#dc2626", "#0891b2", "#ca8a04", "#0d9488", "#4f46e5", "#be185d", "#57534e",
];

const FIELDS = [
  {
    name: "foodAvoids",
    label: strings.family.avoids,
    hint: strings.family.avoidsHint,
  },
  {
    name: "foodLikes",
    label: strings.family.likes,
    hint: strings.family.likesHint,
  },
  {
    name: "favoriteDishes",
    label: strings.family.favorites,
    hint: strings.family.favoritesHint,
  },
] as const;

const ACTIVITY_OPTIONS = ACTIVITY_IDS.map((value) => ({
  value,
  ...ACTIVITIES[value],
}));
const LOOK_OPTIONS = LOOK_IDS.map((value) => {
  const when = lookCondition(value);
  return {
    value,
    label: LOOKS[value].label,
    emoji: LOOKS[value].emoji,
    hint: when && `Kun ${LOOK_CONDITIONS[when]}`,
  };
});

/** The page's #hash: the overview links to a member as /family#member-<id>. */
function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}
const currentHash = () => window.location.hash;
const noHash = () => "";

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

/**
 * One member's card: collapsed to the name until tapped. The member the page was opened
 * for (from the overview) starts open and in view.
 */
export function PreferencesForm({ member }: { member: Member }) {
  const id = useId();
  const anchor = `member-${member.id}`;
  const targeted =
    useSyncExternalStore(subscribeHash, currentHash, noHash) === `#${anchor}`;
  // Null until tapped: then the member's own choice, over the link's.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? targeted;
  // One member open at a time.
  useAccordion("family-members", member.id, open, useCallback(() => setToggled(false), []));

  useEffect(() => {
    if (targeted)
      document.getElementById(anchor)?.scrollIntoView({ block: "start" });
  }, [targeted, anchor]);

  const [values, setValues] = useState({
    foodAvoids: member.foodAvoids,
    foodLikes: member.foodLikes,
    favoriteDishes: member.favoriteDishes,
    activities: member.activities,
    looks: member.looks,
    // As typed; saved as a whole number of cm, or none when empty.
    color: member.color,
    height: member.heightCm === null ? "" : String(member.heightCm),
  });
  const [saved, setSaved] = useState(values);
  const [isSaving, startSaving] = useTransition();
  const isDirty =
    FIELDS.some((field) => values[field.name] !== saved[field.name]) ||
    !sameSet(values.activities, saved.activities) ||
    !sameSet(values.looks, saved.looks) ||
    values.height !== saved.height ||
    values.color !== saved.color;
  const heightCm = values.height.trim() === "" ? null : Math.round(Number(values.height));
  const heightValid = heightCm === null || (Number.isFinite(heightCm) && heightCm >= MIN_HEIGHT_CM && heightCm <= MAX_HEIGHT_CM);
  const [failed, setFailed] = useState(false);

  // Saved by itself a moment after the last change (so not on every key typed).
  useEffect(() => {
    if (!isDirty || !heightValid) return;
    const timer = setTimeout(() => {
      const snapshot = values;
      startSaving(async () => {
        const { height, ...rest } = snapshot;
        try {
          await saveMember({ memberId: member.id, ...rest, heightCm: height.trim() === "" ? null : Math.round(Number(height)) });
          setSaved(snapshot);
          setFailed(false);
        } catch {
          setFailed(true);
        }
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [values, isDirty, heightValid, member.id]);
  const status = failed
    ? strings.family.saveFailed
    : isSaving || (isDirty && heightValid)
      ? strings.family.saving
      : null;

  return (
    <form
      id={anchor}
      className="member-card relative p-2 has-[[aria-haspopup][aria-expanded=true]]:z-10"
      onSubmit={(event) => event.preventDefault()}
    >
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => setToggled(!open)}
          className="flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 py-1.5 text-left font-semibold hover:text-stone-900"
        >
          <Avatar name={member.name} color={values.color} />
          <span className="flex-1">{member.name}</span>
          <span aria-live="polite" className={`text-xs font-normal ${failed ? "text-amber-700" : "text-stone-500"}`}>
            {status}
          </span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
            className={`shrink-0 text-stone-500 transition-transform ${open ? "rotate-180" : ""}`}
          >
            <path
              d="M6 9l6 6 6-6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </h2>

      <Fold
        open={open}
        id={`${id}-body`}
        // Hangs on a line down from the avatar, like a day in the meal plan; each section
        // a dot on it.
        className="mb-2 ml-[25px] border-l-2 border-lilac/40 pr-3 pl-3.5"
      >
        <Section title={strings.family.edit} group={`${id}-sections`}>
        {FIELDS.map((field) => (
          <div key={field.name}>
            <label
              htmlFor={`${id}-${field.name}`}
              className="text-sm font-medium"
            >
              {field.label}
            </label>
            <textarea
              id={`${id}-${field.name}`}
              value={values[field.name]}
              onChange={(event) =>
                setValues({ ...values, [field.name]: event.target.value })
              }
              placeholder={field.hint}
              rows={2}
              maxLength={1000}
              className="mt-1 block w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            />
          </div>
        ))}
        </Section>

        <Section title={strings.family.schedule} group={`${id}-sections`}>
          <ScheduleEditor memberId={member.id} initial={member.schedule} />
        </Section>

        {/* How they look and what they do on the grass. */}
        <Section title={strings.family.figure} group={`${id}-sections`}>
        <fieldset>
          <legend className="text-sm font-medium">{strings.family.color}</legend>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setValues({ ...values, color })}
                aria-label={color}
                aria-pressed={values.color === color}
                className="size-9 rounded-full ring-offset-2 ring-offset-night aria-pressed:ring-2 aria-pressed:ring-stone-900"
                style={{ background: color }}
              />
            ))}
            {/* Any other colour. */}
            <label
              className={`relative flex size-9 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-stone-300 ring-offset-2 ring-offset-night ${
                COLORS.includes(values.color) ? "" : "ring-2 ring-stone-900"
              }`}
              style={COLORS.includes(values.color) ? undefined : { background: values.color }}
              title={strings.family.otherColor}
            >
              <span aria-hidden className="text-lg leading-none text-stone-600">{COLORS.includes(values.color) ? "+" : ""}</span>
              <input
                type="color"
                value={values.color}
                onChange={(event) => setValues({ ...values, color: event.target.value.toLowerCase() })}
                aria-label={strings.family.otherColor}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${id}-height`} className="text-sm font-medium">
            {strings.family.height}
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              id={`${id}-height`}
              type="number"
              inputMode="numeric"
              min={MIN_HEIGHT_CM}
              max={MAX_HEIGHT_CM}
              value={values.height}
              onChange={(event) => setValues({ ...values, height: event.target.value })}
              aria-invalid={!heightValid}
              className="block w-24 rounded-xl border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            />
            <span className="text-sm text-stone-600">cm</span>
          </div>
          <p className="mt-1 text-xs text-stone-500">{strings.family.heightHint}</p>
        </div>

        <MultiSelect
          label={strings.family.activities}
          hint={strings.family.activitiesHint}
          options={ACTIVITY_OPTIONS}
          value={values.activities}
          onChange={(activities) =>
            setValues({ ...values, activities: activities as ActivityId[] })
          }
        />
        <MultiSelect
          label={strings.family.looks}
          hint={strings.family.looksHint}
          options={LOOK_OPTIONS}
          value={values.looks}
          onChange={(looks) =>
            setValues({ ...values, looks: looks as LookId[] })
          }
        />
        </Section>

      </Fold>
    </form>
  );
}

/** A folded section on the member's line, its title marked by a dot on the line. */
function Section({ title, group, children }: { title: string; group: string; children: ReactNode }) {
  return (
    // One section of a member open at a time.
    <details name={group} className="group">
      <summary className="relative flex min-h-11 cursor-pointer list-none items-center gap-2 select-none hover:text-stone-900 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="absolute top-1/2 -left-[19px] size-2 -translate-y-1/2 rounded-full bg-lilac" />
        <span className="font-medium">{title}</span>
        <svg aria-hidden viewBox="0 0 20 20" className="ml-auto size-4 fill-none stroke-stone-500 stroke-2 transition group-open:rotate-180">
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="space-y-3 pt-1 pb-3">{children}</div>
    </details>
  );
}
