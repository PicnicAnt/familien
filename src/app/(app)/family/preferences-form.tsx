"use client";

import {
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  useTransition,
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
};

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
    height: member.heightCm === null ? "" : String(member.heightCm),
  });
  const [saved, setSaved] = useState(values);
  const [isSaving, startSaving] = useTransition();
  const isDirty =
    FIELDS.some((field) => values[field.name] !== saved[field.name]) ||
    !sameSet(values.activities, saved.activities) ||
    !sameSet(values.looks, saved.looks) ||
    values.height !== saved.height;
  const heightCm = values.height.trim() === "" ? null : Math.round(Number(values.height));
  const heightValid = heightCm === null || (Number.isFinite(heightCm) && heightCm >= MIN_HEIGHT_CM && heightCm <= MAX_HEIGHT_CM);

  return (
    <form
      id={anchor}
      className="member-card relative rounded-3xl has-[[aria-haspopup][aria-expanded=true]]:z-10 bg-night/60 p-2 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md"
      onSubmit={(event) => {
        event.preventDefault();
        const snapshot = values;
        startSaving(async () => {
          const { height, ...rest } = snapshot;
          await saveMember({ memberId: member.id, ...rest, heightCm: height.trim() === "" ? null : Math.round(Number(height)) });
          setSaved(snapshot);
        });
      }}
    >
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => setToggled(!open)}
          className="flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 py-1.5 text-left font-semibold hover:bg-[rgba(255,255,255,0.04)]"
        >
          <Avatar name={member.name} color={member.color} />
          <span className="flex-1">{member.name}</span>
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

      {/* Hidden rather than removed, so unsaved changes survive folding the card. */}
      <div
        id={`${id}-body`}
        hidden={!open}
        className="space-y-3 px-3 pt-1 pb-3"
      >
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

        <div className="flex justify-end" aria-live="polite">
          <button
            type="submit"
            disabled={!isDirty || isSaving || !heightValid}
            className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {isSaving
              ? strings.family.saving
              : isDirty
                ? strings.family.save
                : strings.family.saved}
          </button>
        </div>
      </div>
    </form>
  );
}
