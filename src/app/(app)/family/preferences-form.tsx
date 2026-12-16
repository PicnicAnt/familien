"use client";

import { useId, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { MultiSelect } from "@/components/multi-select";
import { ACTIVITIES, ACTIVITY_IDS, type ActivityId } from "@/lib/activities";
import { LOOK_CONDITIONS, LOOK_IDS, LOOKS, lookCondition, type LookId } from "@/lib/looks";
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
};

const FIELDS = [
  { name: "foodAvoids", label: strings.family.avoids, hint: strings.family.avoidsHint },
  { name: "foodLikes", label: strings.family.likes, hint: strings.family.likesHint },
  { name: "favoriteDishes", label: strings.family.favorites, hint: strings.family.favoritesHint },
] as const;

const ACTIVITY_OPTIONS = ACTIVITY_IDS.map((value) => ({ value, ...ACTIVITIES[value] }));
const LOOK_OPTIONS = LOOK_IDS.map((value) => {
  const when = lookCondition(value);
  return { value, label: LOOKS[value].label, emoji: LOOKS[value].emoji, hint: when && `Kun ${LOOK_CONDITIONS[when]}` };
});

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((item) => b.includes(item));

export function PreferencesForm({ member }: { member: Member }) {
  const id = useId();
  const [values, setValues] = useState({
    foodAvoids: member.foodAvoids,
    foodLikes: member.foodLikes,
    favoriteDishes: member.favoriteDishes,
    activities: member.activities,
    looks: member.looks,
  });
  const [saved, setSaved] = useState(values);
  const [isSaving, startSaving] = useTransition();
  const isDirty =
    FIELDS.some((field) => values[field.name] !== saved[field.name]) ||
    !sameSet(values.activities, saved.activities) ||
    !sameSet(values.looks, saved.looks);

  return (
    <form
      id={`member-${member.id}`}
      className="member-card relative space-y-3 rounded-3xl has-[[aria-expanded=true]]:z-10 bg-night/60 p-5 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md"
      onSubmit={(event) => {
        event.preventDefault();
        const snapshot = values;
        startSaving(async () => {
          await saveMember({ memberId: member.id, ...snapshot });
          setSaved(snapshot);
        });
      }}
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <Avatar name={member.name} color={member.color} />
        {member.name}
      </h2>

      {FIELDS.map((field) => (
        <div key={field.name}>
          <label htmlFor={`${id}-${field.name}`} className="text-sm font-medium">
            {field.label}
          </label>
          <textarea
            id={`${id}-${field.name}`}
            value={values[field.name]}
            onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
            placeholder={field.hint}
            rows={2}
            maxLength={1000}
            className="mt-1 block w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
          />
        </div>
      ))}

      <MultiSelect
        label={strings.family.activities}
        hint={strings.family.activitiesHint}
        options={ACTIVITY_OPTIONS}
        value={values.activities}
        onChange={(activities) => setValues({ ...values, activities: activities as ActivityId[] })}
      />
      <MultiSelect
        label={strings.family.looks}
        hint={strings.family.looksHint}
        options={LOOK_OPTIONS}
        value={values.looks}
        onChange={(looks) => setValues({ ...values, looks: looks as LookId[] })}
      />

      <div className="flex justify-end" aria-live="polite">
        <button
          type="submit"
          disabled={!isDirty || isSaving}
          className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {isSaving ? strings.family.saving : isDirty ? strings.family.save : strings.family.saved}
        </button>
      </div>
    </form>
  );
}
