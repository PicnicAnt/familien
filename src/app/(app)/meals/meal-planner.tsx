"use client";

import { useId, useState } from "react";
import { addDaysIso, formatWeekday } from "@/lib/dates";
import { COOKING_TIMES, type CookingTime, type MealDayDto } from "@/lib/meal-types";
import { formatPrice, storeColor, storeName } from "@/lib/stores";
import { strings } from "@/lib/strings";
import {
  addMealToShoppingList,
  clearMealDay,
  saveMealDay,
  suggestMeals,
} from "./actions";

type Member = { id: string; name: string; color: string };

export function MealPlanner({
  today,
  initialDays,
  family,
}: {
  today: string;
  initialDays: MealDayDto[];
  family: Member[];
}) {
  const [days, setDays] = useState(initialDays);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  const replace = (fresh: MealDayDto[]) =>
    setDays((current) =>
      current.map((day) => fresh.find((entry) => entry.date === day.date) ?? day),
    );

  const setBusyDates = (dates: string[], value: boolean) =>
    setBusy((current) => {
      const next = new Set(current);
      for (const date of dates) {
        if (value) next.add(date);
        else next.delete(date);
      }
      return next;
    });

  async function run(dates: string[], action: () => Promise<MealDayDto[] | null>) {
    setMessage(null);
    setBusyDates(dates, true);
    try {
      const fresh = await action();
      if (fresh) replace(fresh);
    } catch {
      setMessage(strings.meals.saveError);
    } finally {
      setBusyDates(dates, false);
    }
  }

  function update(date: string, patch: Parameters<typeof saveMealDay>[1]) {
    setDays((current) => current.map((day) => (day.date === date ? { ...day, ...patch } : day)));
    void run([date], async () => [await saveMealDay(date, patch)]);
  }

  function suggest(dates: string[]) {
    if (dates.length === 0) {
      setMessage(strings.meals.nothingToSuggest);
      return;
    }
    void run(dates, async () => {
      const result = await suggestMeals(dates);
      if (!result.ok) {
        setMessage(strings.meals.suggestError);
        return null;
      }
      return result.days;
    });
  }

  const emptyDates = days
    .filter((day) => !day.dish && day.cookingTime !== "none")
    .map((day) => day.date);
  const isSuggestingAll = emptyDates.length > 0 && emptyDates.every((date) => busy.has(date));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => suggest(emptyDates)}
          disabled={busy.size > 0}
          aria-busy={isSuggestingAll}
          className="flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-3 font-medium text-white disabled:opacity-50"
        >
          <SparkleIcon className={isSuggestingAll ? "animate-pulse" : ""} />
          {strings.meals.suggestEmpty}
        </button>
        <span className="text-sm text-stone-500" aria-live="polite">
          {isSuggestingAll ? strings.meals.suggesting : strings.meals.suggestEmptyHint}
        </span>
      </div>

      {message && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {message}
        </p>
      )}

      <ol className="space-y-3">
        {days.map((day) => (
          <li key={day.date}>
            <DayCard
              day={day}
              label={dayLabel(day.date, today)}
              family={family}
              isBusy={busy.has(day.date)}
              anyBusy={busy.size > 0}
              onChange={(patch) => update(day.date, patch)}
              onSuggest={() => suggest([day.date])}
              onClear={() => void run([day.date], async () => [await clearMealDay(day.date)])}
              onAddToList={() =>
                void run([day.date], async () => [await addMealToShoppingList(day.date)])
              }
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function dayLabel(date: string, today: string): string {
  const weekday = formatWeekday(date);
  const capitalized = weekday.charAt(0).toLocaleUpperCase("da-DK") + weekday.slice(1);
  if (date === today) return `${strings.meals.today} · ${capitalized}`;
  if (date === addDaysIso(today, 1)) return `${strings.meals.tomorrow} · ${capitalized}`;
  return capitalized;
}

function DayCard({
  day,
  label,
  family,
  isBusy,
  anyBusy,
  onChange,
  onSuggest,
  onClear,
  onAddToList,
}: {
  day: MealDayDto;
  label: string;
  family: Member[];
  isBusy: boolean;
  anyBusy: boolean;
  onChange: (patch: Parameters<typeof saveMealDay>[1]) => void;
  onSuggest: () => void;
  onClear: () => void;
  onAddToList: () => void;
}) {
  const id = useId();
  const noCooking = day.cookingTime === "none";
  const homeCount = family.filter((member) => !day.absentMemberIds.includes(member.id)).length;

  function toggleMember(memberId: string) {
    const absent = day.absentMemberIds.includes(memberId)
      ? day.absentMemberIds.filter((entry) => entry !== memberId)
      : [...day.absentMemberIds, memberId];
    onChange({ absentMemberIds: absent });
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      aria-busy={isBusy}
      className={`space-y-3 rounded-2xl p-4 shadow-sm ring-1 ring-stone-200 ${
        noCooking ? "bg-stone-50" : "bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="font-semibold">
          {label}
        </h2>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          <span className="sr-only">{strings.meals.cookingTime}</span>
          <select
            value={day.cookingTime}
            onChange={(event) => onChange({ cookingTime: event.target.value as CookingTime })}
            className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
          >
            {COOKING_TIMES.map((time) => (
              <option key={time} value={time}>
                {strings.meals.cookingTimes[time]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={strings.meals.home}>
        <span className="mr-1 text-xs font-medium text-stone-500">
          {homeCount === 0 ? strings.meals.nobodyHome : strings.meals.home}
        </span>
        {family.map((member) => {
          const home = !day.absentMemberIds.includes(member.id);
          return (
            <button
              key={member.id}
              type="button"
              aria-pressed={home}
              aria-label={strings.meals.homeToggle(member.name)}
              onClick={() => toggleMember(member.id)}
              className={`flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-medium ring-1 transition ${
                home ? "bg-white text-stone-800 ring-stone-300" : "bg-stone-100 text-stone-400 line-through ring-stone-200"
              }`}
            >
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded-full text-[10px] text-white"
                style={{ backgroundColor: home ? member.color : "#a8a29e" }}
              >
                {member.name[0]}
              </span>
              {member.name}
            </button>
          );
        })}
      </div>

      {noCooking ? (
        <p className="text-sm text-stone-500">{strings.meals.noCooking}</p>
      ) : (
        <>
          <DishInput
            key={day.dish}
            value={day.dish}
            label={strings.meals.dishLabel(label)}
            disabled={isBusy}
            onSave={(dish) => onChange({ dish })}
          />

          {isBusy && !day.dish && (
            <p className="animate-pulse text-sm text-stone-500">{strings.meals.suggesting}</p>
          )}

          {day.description && <p className="text-sm text-stone-600">{day.description}</p>}

          {day.offers.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-stone-500">{strings.meals.onOffer}</p>
              <ul className="flex flex-wrap gap-1">
                {day.offers.map((offer, index) => (
                  <li
                    key={index}
                    className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200"
                  >
                    <span aria-hidden className="size-2 rounded-full" style={{ background: storeColor(offer.storeId) }} />
                    <span className="font-medium">{storeName(offer.storeId)}</span>
                    {offer.heading}
                    {offer.quantity ? ` (${offer.quantity})` : ""}, {formatPrice(offer.priceOre)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {day.ingredients.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-stone-600">
                {strings.meals.ingredients(day.ingredients.length)}
              </summary>
              <p className="mt-1 text-stone-600">{day.ingredients.join(", ")}</p>
            </details>
          )}

          <div className="flex flex-wrap gap-2">
            {day.ingredients.length > 0 && (
              <button
                type="button"
                onClick={onAddToList}
                disabled={isBusy || day.addedToList}
                className="rounded-lg bg-stone-100 px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-200 disabled:opacity-60"
              >
                {day.addedToList ? `✓ ${strings.meals.addedToList}` : strings.meals.addToList}
              </button>
            )}
            <button
              type="button"
              onClick={onSuggest}
              disabled={anyBusy || homeCount === 0}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50"
            >
              <SparkleIcon />
              {strings.meals.newSuggestion}
            </button>
            {day.dish && (
              <button
                type="button"
                onClick={onClear}
                disabled={isBusy}
                className="rounded-lg px-3 py-2 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-50"
              >
                {strings.meals.clear}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** The dish name, editable in place. Saved on Enter or when the field loses focus. */
function DishInput({
  value,
  label,
  disabled,
  onSave,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onSave: (dish: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft.trim() !== value) onSave(draft.trim());
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(value);
      }}
      disabled={disabled}
      maxLength={120}
      enterKeyHint="done"
      placeholder={strings.meals.dishPlaceholder}
      aria-label={label}
      className="w-full rounded-xl border border-transparent bg-stone-50 px-3 py-2 text-lg font-medium outline-none placeholder:font-normal placeholder:text-stone-400 hover:border-stone-200 focus:border-stone-400 focus:bg-white disabled:opacity-60"
    />
  );
}

function SparkleIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`size-4 fill-current ${className}`}>
      <path d="M10 2l1.8 4.7L16.5 8.5l-4.7 1.8L10 15l-1.8-4.7L3.5 8.5l4.7-1.8zM15.5 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}
