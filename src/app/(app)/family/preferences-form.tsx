"use client";

import { useId, useState, useTransition } from "react";
import { strings } from "@/lib/strings";
import { saveFoodPreferences } from "./actions";

type Member = {
  id: string;
  name: string;
  color: string;
  foodAvoids: string;
  foodLikes: string;
  favoriteDishes: string;
};

const FIELDS = [
  { name: "foodAvoids", label: strings.family.avoids, hint: strings.family.avoidsHint },
  { name: "foodLikes", label: strings.family.likes, hint: strings.family.likesHint },
  { name: "favoriteDishes", label: strings.family.favorites, hint: strings.family.favoritesHint },
] as const;

export function PreferencesForm({ member }: { member: Member }) {
  const id = useId();
  const [values, setValues] = useState({
    foodAvoids: member.foodAvoids,
    foodLikes: member.foodLikes,
    favoriteDishes: member.favoriteDishes,
  });
  const [saved, setSaved] = useState(values);
  const [isSaving, startSaving] = useTransition();
  const isDirty = FIELDS.some((field) => values[field.name] !== saved[field.name]);

  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"
      onSubmit={(event) => {
        event.preventDefault();
        const snapshot = values;
        startSaving(async () => {
          await saveFoodPreferences({ memberId: member.id, ...snapshot });
          setSaved(snapshot);
        });
      }}
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <span
          aria-hidden
          className="flex size-7 items-center justify-center rounded-full text-sm text-white"
          style={{ backgroundColor: member.color }}
        >
          {member.name[0]}
        </span>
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
