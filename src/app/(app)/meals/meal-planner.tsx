"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, useCallback } from "react";
import { ServingsStepper, useServings } from "@/components/servings-stepper";
import { parseServings, scaleAmount } from "@/lib/servings";
import { cancelAiWork } from "@/lib/ai-cancel";
import { Avatar } from "@/components/avatar";
import { addDaysIso, formatWeekday } from "@/lib/dates";
import type { DayEvent } from "@/lib/day-events";
import {
  COOKING_TIMES,
  COOKING_TIME_EMOJI,
  type CookingTime,
  type MealDayDto,
  type MealIngredient,
  type MealRecipe,
  isOwnRecipe,
} from "@/lib/meal-types";
import { formatPrice, storeName } from "@/lib/stores";
import { StoreIcon } from "@/components/store-icon";
import { haveIngredient, inventoryWords } from "@/lib/inventory-match";
import { strings } from "@/lib/strings";
import {
  addIngredientsToShoppingList,
  clearMealDay,
  findMealRecipe,
  saveMealDay,
  suggestMealOptions,
  chooseMeal,
  type MealOption,
} from "./actions";
import { Fold, useAccordion } from "@/components/fold";
import { Select } from "@/components/select";

type Member = { id: string; name: string; color: string };

const SHOW_OFFERS_KEY = "offers:meals";


export function MealPlanner({
  today,
  initialDays,
  events,
  family,
  inventory: inventoryItems,
  inventoryListId,
}: {
  today: string;
  initialDays: MealDayDto[];
  /** Calendar events per day ("YYYY-MM-DD"). */
  events: Record<string, DayEvent[]>;
  family: Member[];
  /** What the family has at home (the inventory lists): those ingredients start unchecked. */
  inventory: string[];
  /** The inventory list the ingredients link to; none yet: the lists page, to make one. */
  inventoryListId: string | null;
}) {
  const inventory = useMemo(() => inventoryWords(inventoryItems), [inventoryItems]);
  const [days, setDays] = useState(initialDays);
  // Saves still on their way (see persist): a fresh copy of the page that comes meanwhile would
  // undo what is shown, so it waits until they are done.
  const [saving, setSaving] = useState(0);
  // A fresh copy of the page (see RefreshIfStale) brings newer days.
  const [shownInitial, setShownInitial] = useState(initialDays);
  if (initialDays !== shownInitial && saving === 0) {
    setShownInitial(initialDays);
    setDays(initialDays);
  }
  // Offers on the ingredients: off unless turned on (remembered on this device).
  const [showOffers, setShowOffersState] = useState(false);
  useEffect(() => {
    // localStorage is only available after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowOffersState(localStorage.getItem(SHOW_OFFERS_KEY) === "true");
  }, []);
  function toggleOffers() {
    const next = !showOffers;
    localStorage.setItem(SHOW_OFFERS_KEY, String(next));
    setShowOffersState(next);
  }
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  const replace = (fresh: MealDayDto[]) =>
    setDays((current) =>
      current.map((day) => fresh.find((entry) => entry.date === day.date) ?? day),
    );

  // Recipe searches run in the background and don't block the day.
  const [recipeSearch, setRecipeSearch] = useState<Map<string, RecipeSearch>>(new Map());

  const setRecipeState = (date: string, state: RecipeSearch | null) =>
    setRecipeSearch((current) => {
      const next = new Map(current);
      if (state) next.set(date, state);
      else next.delete(date);
      return next;
    });

  /**
   * The token of the AI work running per day ("suggest:<date>", "recipe:<date>"). Tapping a
   * busy AI button stops it: the token is dropped (its answer is then ignored) and the
   * server is told not to save (cancelAiWork).
   */
  const workTokens = useRef(new Map<string, string>());
  const isCurrent = (key: string, token: string) => workTokens.current.get(key) === token;

  function stopWork(keys: string[]) {
    const tokens = new Set(keys.map((key) => workTokens.current.get(key)).filter((token) => token !== undefined));
    for (const key of keys) workTokens.current.delete(key);
    for (const token of tokens) cancelAiWork(token);
  }

  function stopRecipe(date: string) {
    stopWork([`recipe:${date}`]);
    setRecipeState(date, null);
  }

  /** `afterSuggest`: the search goes on from Foreslå ret, so it shows as part of it. */
  function findRecipes(fresh: MealDayDto[], another = false, afterSuggest = false) {
    for (const day of fresh) {
      if (!day.dish || (!another && day.recipe && day.recipe.steps.length > 0)) continue;
      const key = `recipe:${day.date}`;
      const token = crypto.randomUUID();
      workTokens.current.set(key, token);
      setRecipeState(day.date, afterSuggest ? "afterSuggest" : "searching");
      void findMealRecipe(day.date, another, token)
        .then((result) => {
          if (!isCurrent(key, token)) return;
          workTokens.current.delete(key);
          // A failed search (e.g. the AI service is unavailable) is not the same as no recipe.
          if (!result.ok) setMessage(strings.meals.recipeError);
          const found = result.ok ? result.days[0] : undefined;
          if (found) replace([found]);
          if (another) {
            const changed = found?.recipe && found.recipe.url !== day.recipe?.url;
            setRecipeState(day.date, changed ? null : "noOther");
          } else {
            setRecipeState(day.date, found?.recipe ? null : "notFound");
          }
        })
        .catch(() => {
          if (!isCurrent(key, token)) return;
          workTokens.current.delete(key);
          setMessage(strings.meals.recipeError);
          setRecipeState(day.date, another ? "noOther" : "notFound");
        });
    }
  }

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

  /**
   * A change to a day, shown at once (optimistic) and saved meanwhile, without locking anything.
   * The server's day replaces it when saved, unless the day was changed again since. If saving
   * fails, the day goes back to how it was (unless changed again since) and a message says so.
   * The promise settles when it is saved (or has failed).
   */
  const dayVersions = useRef(new Map<string, number>());
  async function persist(date: string, change: (day: MealDayDto) => MealDayDto, save: () => Promise<MealDayDto>): Promise<MealDayDto | null> {
    setMessage(null);
    const version = (dayVersions.current.get(date) ?? 0) + 1;
    dayVersions.current.set(date, version);
    let before: MealDayDto | undefined;
    setDays((current) =>
      current.map((day) => {
        if (day.date !== date) return day;
        before = day;
        return change(day);
      }),
    );
    setSaving((count) => count + 1);
    try {
      const fresh = await save();
      if (dayVersions.current.get(date) === version) replace([fresh]);
      return fresh;
    } catch {
      setMessage(strings.meals.saveError);
      if (dayVersions.current.get(date) === version && before) {
        const previous = before;
        replace([previous]);
      }
      return null;
    } finally {
      setSaving((count) => count - 1);
    }
  }

  /** A dish typed but not saved yet, and Find opskrift tapped: saved first, then searched. */
  function saveAndFind(date: string, dish: string) {
    void persist(date, (day) => withPatch(day, { dish }), () => saveMealDay(date, { dish })).then((saved) => {
      if (saved) findRecipes([saved]);
    });
  }

  /** Shown at once, saved meanwhile; the promise settles when it is saved. */
  async function update(date: string, patch: Parameters<typeof saveMealDay>[1]) {
    await persist(date, (day) => withPatch(day, patch), () => saveMealDay(date, patch));
  }

  // Who is home: shown at once, saved once the ticking stops, and without locking the day.
  // An answer from an earlier save never undoes a newer tick.
  const homeSaves = useRef(
    new Map<string, { timer: ReturnType<typeof setTimeout>; version: number; ids: string[]; done: boolean }>(),
  );
  function setAbsent(date: string, absentMemberIds: string[]) {
    setDays((current) => current.map((day) => (day.date === date ? { ...day, absentMemberIds } : day)));
    const previous = homeSaves.current.get(date);
    clearTimeout(previous?.timer);
    const version = (previous?.version ?? 0) + 1;
    const timer = setTimeout(() => void saveHome(date, version), 600);
    homeSaves.current.set(date, { timer, version, ids: absentMemberIds, done: false });
  }
  async function saveHome(date: string, version: number) {
    const pending = homeSaves.current.get(date);
    if (!pending || pending.done) return;
    clearTimeout(pending.timer);
    pending.done = true;
    try {
      const fresh = await saveMealDay(date, { absentMemberIds: pending.ids });
      if (homeSaves.current.get(date)?.version === version) replace([fresh]);
    } catch {
      setMessage(strings.meals.saveError);
    }
  }
  /** Saves ticks still waiting, so a suggestion knows who is home. */
  const flushHome = (dates: string[]) =>
    Promise.all(
      dates.map((date) => {
        const pending = homeSaves.current.get(date);
        return pending && !pending.done ? saveHome(date, pending.version) : undefined;
      }),
    );

  /** Days Claude is suggesting a dish for: their suggest button spins. */
  const [suggesting, setSuggesting] = useState<Set<string>>(new Set());

  function stopSuggest(dates: string[]) {
    stopWork(dates.map((date) => `suggest:${date}`));
    setSuggesting((current) => new Set([...current].filter((date) => !dates.includes(date))));
    setBusyDates(dates, false);
  }

  /** Foreslå ret's dishes per day, to choose from (the most fitting first). */
  const [options, setOptions] = useState<Record<string, MealOption[]>>({});
  const dropOptions = (date: string) =>
    setOptions((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== date)));

  /** Several dishes for each day to choose from; nothing saved until one is chosen. */
  function suggestOptions(dates: string[]) {
    const token = crypto.randomUUID();
    for (const date of dates) {
      workTokens.current.set(`suggest:${date}`, token);
      dropOptions(date);
    }
    setSuggesting((current) => new Set([...current, ...dates]));
    void run(dates, async () => {
      try {
        await flushHome(dates);
        const result = await suggestMealOptions(dates, token);
        // Stopped meanwhile: the answer is not shown.
        const live = dates.filter((date) => isCurrent(`suggest:${date}`, token));
        for (const date of live) workTokens.current.delete(`suggest:${date}`);
        if (live.length === 0) return null;
        if (!result.ok) setMessage(strings.meals.suggestError);
        else if (Object.keys(result.options).length === 0) setMessage(strings.meals.noOptions);
        else
          setOptions((current) => ({
            ...current,
            ...Object.fromEntries(Object.entries(result.options).filter(([date]) => live.includes(date))),
          }));
        return null;
      } finally {
        setSuggesting((current) => new Set([...current].filter((date) => !dates.includes(date))));
      }
    });
  }

  /** A dish chosen from the options: saved, and its recipe found right away. */
  function choose(date: string, option: MealOption) {
    const offered = options[date];
    dropOptions(date);
    void persist(
      date,
      (day) => ({ ...day, dish: option.dish, description: option.description, ingredients: [], recipe: null }),
      () => chooseMeal(date, option),
    ).then((day) => {
      if (day) findRecipes([day], false, true);
      // Not saved: the options are back, to choose again.
      else if (offered) setOptions((current) => ({ ...current, [date]: offered }));
    });
  }

  function suggest(dates: string[]) {
    if (dates.length === 0) {
      setMessage(strings.meals.nothingToSuggest);
      return;
    }
    suggestOptions(dates);
  }


  const emptyDates = days
    .filter((day) => !day.dish && day.cookingTime !== "none")
    .map((day) => day.date);
  const isSuggestingAll = emptyDates.length > 0 && emptyDates.every((date) => suggesting.has(date));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => (isSuggestingAll ? stopSuggest([...suggesting]) : suggest(emptyDates))}
          disabled={busy.size > 0 && !isSuggestingAll}
          aria-busy={isSuggestingAll}
          aria-label={isSuggestingAll ? `${strings.meals.suggestEmpty}, ${strings.ai.stopHint}` : undefined}
          // Light text on a dark glass chip, like the weather on the overview.
          className={`sky-chip relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${
            isSuggestingAll ? "ai-busy" : ""
          }`}
        >
          <SparkleIcon />
          {strings.meals.suggestEmpty}
        </button>
        <span className="sr-only" aria-live="polite">
          {isSuggestingAll ? strings.meals.suggesting : ""}
        </span>
        <button
          type="button"
          onClick={toggleOffers}
          aria-pressed={showOffers}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
            showOffers
              ? "border border-transparent bg-amber-100 text-amber-900"
              : "sky-chip"
          }`}
        >
          <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
            <path d="M10.5 3H16a1 1 0 0 1 1 1v5.5l-7.5 7.5L3 10.5 10.5 3Z" />
            <circle cx="13.5" cy="6.5" r="1" />
          </svg>
          {showOffers ? strings.lists.hideOffers : strings.lists.showOffers}
        </button>
      </div>

      {message && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {message}
        </p>
      )}

      {/* One card with a line between the days, like Dokumentation. */}
      <ol className="divide-y divide-stone-200 rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {days.map((day) => (
          <li key={day.date}>
            <DayCard
              inventory={inventory}
              inventoryHref={inventoryListId ? `/lists/${inventoryListId}` : "/lists"}
              day={day}
              label={dayLabel(day.date, today)}
              defaultOpen={day.date === today}
              events={events[day.date] ?? []}
              family={family}
              isBusy={busy.has(day.date)}
              isSuggesting={suggesting.has(day.date)}
              anyBusy={busy.size > 0}
              showOffers={showOffers}
              onChange={(patch) => update(day.date, patch)}
              onAbsentChange={(ids) => setAbsent(day.date, ids)}
              onSuggest={() => suggest([day.date])}
              options={options[day.date] ?? null}
              onChoose={(option) => choose(day.date, option)}
              onCloseOptions={() => dropOptions(day.date)}
              onStopSuggest={() => stopSuggest([day.date])}
              onStopRecipe={() => stopRecipe(day.date)}
              onFindRecipe={() => findRecipes([day])}
              onSaveAndFind={(dish) => saveAndFind(day.date, dish)}
              recipeSearch={recipeSearch.get(day.date) ?? null}
              onClear={() =>
                void persist(
                  day.date,
                  (current) => ({ ...current, dish: "", description: "", ingredients: [], recipe: null }),
                  () => clearMealDay(day.date),
                )
              }
              onAddToList={(names) =>
                void persist(
                  day.date,
                  (current) => ({
                    ...current,
                    ingredients: current.ingredients.map((item) => (names.includes(item.name) ? { ...item, onList: true } : item)),
                  }),
                  () => addIngredientsToShoppingList(day.date, names),
                )
              }
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The day's calendar, to see who is home to eat and how busy the day is. Events during dinner
 * stand out; they are the ones that matter for the meal.
 */
function DayEvents({ events }: { events: DayEvent[] }) {
  const away = events.some((event) => event.atDinner);
  return (
    <div className="flex gap-2 text-sm">
      <svg aria-hidden viewBox="0 0 20 20" className={`mt-0.5 size-4 shrink-0 fill-none stroke-[1.6] ${away ? "stroke-[#ffd166]" : "stroke-stone-500"}`}>
        <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
        <path d="M3 8.5h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
      </svg>
      <ul aria-label={strings.meals.calendarLabel} className="min-w-0 flex-1 space-y-0.5">
      {events.map((event) => (
        <li
          key={event.id}
          className={`flex gap-2 ${event.atDinner ? "font-medium text-[#ffd166]" : "text-stone-500"}`}
        >
          <span className="shrink-0 tabular-nums">{event.time}</span>
          <span className="min-w-0 truncate">{event.title}</span>
          {event.atDinner && <span className="sr-only">{strings.meals.atDinner}</span>}
        </li>
      ))}
      </ul>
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
  inventory,
  inventoryHref,
  day,
  label,
  defaultOpen,
  events,
  family,
  isBusy,
  isSuggesting,
  anyBusy,
  showOffers,
  onChange,
  onAbsentChange,
  onSuggest,
  options,
  onChoose,
  onCloseOptions,
  onStopSuggest,
  onStopRecipe,
  onFindRecipe,
  onSaveAndFind,
  recipeSearch,
  onClear,
  onAddToList,
}: {
  inventory: string[][];
  inventoryHref: string;
  day: MealDayDto;
  label: string;
  /** Today opens; the other days show only their dish until tapped. */
  defaultOpen: boolean;
  events: DayEvent[];
  family: Member[];
  isBusy: boolean;
  isSuggesting: boolean;
  anyBusy: boolean;
  showOffers: boolean;
  onChange: (patch: Parameters<typeof saveMealDay>[1]) => Promise<void>;
  onAbsentChange: (absentMemberIds: string[]) => void;
  onSuggest: () => void;
  /** Foreslå ret's dishes to choose from, the most fitting first; null: none shown. */
  options: MealOption[] | null;
  onChoose: (option: MealOption) => void;
  onCloseOptions: () => void;
  onStopSuggest: () => void;
  onStopRecipe: () => void;
  /** Automatisk: Claude finds a recipe for the dish (saved first, then the web). */
  onFindRecipe: () => void;
  /** A dish typed but not saved yet: save it, then find its recipe. */
  onSaveAndFind: (dish: string) => void;
  recipeSearch: RecipeSearch | null;
  onClear: () => void;
  onAddToList: (names: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  // What the dish field says while typing (for the dish it was typed over): the buttons
  // follow it at once, not only when it is saved.
  const [typed, setTyped] = useState<{ over: string; text: string } | null>(null);
  const dish = (typed && typed.over === day.dish ? typed.text : day.dish).trim();
  const unsaved = dish !== day.dish;
  // One day open at a time.
  useAccordion("meal-days", id, open, useCallback(() => setOpen(false), []));
  const noCooking = day.cookingTime === "none";
  const homeCount = family.filter((member) => !day.absentMemberIds.includes(member.id)).length;

  function toggleMember(memberId: string) {
    const absent = day.absentMemberIds.includes(memberId)
      ? day.absentMemberIds.filter((entry) => entry !== memberId)
      : [...day.absentMemberIds, memberId];
    onAbsentChange(absent);
  }

  const timeSelect = (
    <Select<CookingTime>
      value={day.cookingTime}
      onChange={(cookingTime) => onChange({ cookingTime })}
      aria-label={strings.meals.cookingTime}
      compact
      options={COOKING_TIMES.map((time) => ({
        value: time,
        label: strings.meals.cookingTimes[time],
        icon: COOKING_TIME_EMOJI[time],
      }))}
      className="min-h-10 rounded-lg py-2 pr-2 pl-2.5 text-sm text-stone-700 hover:bg-stone-100"
    />
  );

  return (
    <section
      aria-labelledby={`${id}-title`}
      aria-busy={isBusy}
      className="space-y-3 px-4 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="min-w-0 flex-1 font-semibold">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={`${id}-body`}
            className="-my-2 -ml-1 flex w-full min-w-0 items-center gap-2 rounded-lg py-2 pl-1 text-left hover:text-stone-900"
          >
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              className={`size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition ${open ? "" : "-rotate-90"}`}
            >
              <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="min-w-0">
              <span className="block">{label}</span>
              {/* Folded: the dish (or that there is none) under the day. */}
              {!open && (
                <span className={`block truncate text-sm font-normal ${options && options.length > 0 ? "text-lilac" : day.dish ? "text-stone-700" : "text-stone-500"} ${isBusy ? "animate-pulse" : ""}`}>
                  {isBusy && !day.dish
                    ? strings.meals.suggesting
                    : options && options.length > 0
                      ? strings.meals.optionsWaiting(options.length)
                      : noCooking
                      ? strings.meals.cookingTimes.none
                      : day.dish || strings.overview.noDish}
                </span>
              )}
            </span>
          </button>
        </h2>
        <HomePicker family={family} absentIds={day.absentMemberIds} onToggle={toggleMember} />
      </div>

      <Fold open={open} id={`${id}-body`} className="space-y-3">

      {events.length > 0 && <DayEvents events={events} />}


      {noCooking ? (
        // The choice says it all: "Ingen madlavning".
        <div className="w-fit rounded-lg ring-1 ring-stone-300">{timeSelect}</div>
      ) : (
        <>
          {/* The dish and its description, as one. A recipe link's text lines up with the heading;
              the field keeps its frame inside the day. */}
          <div className={day.recipe ? "-mx-3" : undefined}>
            <div className={`flex items-start gap-2 ${day.recipe ? "pr-3" : ""}`}>
              <div className="min-w-0 flex-1">
                {day.recipe ? (
                  // A recipe found: the dish is its link, as large as the field it replaces.
                  <div className="flex items-start">
                    <RecipeLink recipe={day.recipe} dish={day.dish} />
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(strings.meals.confirmClear(day.dish))) onClear();
                      }}
                      disabled={isBusy}
                      aria-label={strings.meals.clear}
                      title={strings.meals.clear}
                      className="mt-1 ml-auto flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-50"
                    >
                      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
                        <path d="M6 6l8 8M14 6l-8 8" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                ) : (
                <DishInput
                  key={day.dish}
                  value={day.dish}
                  label={strings.meals.dishLabel(label)}
                  disabled={isBusy}
                  onSave={(text) => onChange({ dish: text })}
                  onDraft={(text) => setTyped({ over: day.dish, text })}
                  recipesHref={(text) => `/recipes?til=${day.date}${text.trim() ? `&q=${encodeURIComponent(text.trim())}` : ""}`}
                  // With a recipe found there is more to lose, so it asks first.
                  onClear={() => {
                    if (!day.recipe || window.confirm(strings.meals.confirmClear(day.dish))) onClear();
                  }}
                />
                )}
              </div>
            </div>
            {day.description && (
              // The line runs down from the middle of the recipe icon (10 px in); the text starts where the
              // dish's name does (28 px in).
              <p className={`${day.recipe ? "mr-3 ml-[21px]" : "ml-[9px]"} -mt-0.5 border-l-2 border-lilac/40 pt-0.5 pb-3 pl-[17px] text-[0.9rem] leading-relaxed text-stone-500 italic`}>
                {day.description}
              </p>
            )}
          </div>

          {/* Foreslå ret's dishes, the most fitting first: tap one to choose it. */}
          {options && options.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{strings.meals.chooseOption}</p>
                <button
                  type="button"
                  onClick={onCloseOptions}
                  className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:text-stone-800"
                >
                  {strings.meals.closeOptions}
                </button>
              </div>
              <ol className="divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-300">
                {options.map((option, index) => (
                  <li key={option.dish}>
                    <button
                      type="button"
                      onClick={() => onChoose(option)}
                      disabled={isBusy}
                      className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-stone-100 disabled:opacity-50"
                    >
                      <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-lilac/15 text-xs font-semibold text-lilac">
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium">{option.dish}</span>
                        {option.description && (
                          <span className="block text-sm leading-snug text-stone-500">{option.description}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {isBusy && !day.dish && (
            <p className="animate-pulse text-sm text-stone-500">{strings.meals.suggesting}</p>
          )}


          {/* Hidden while the suggestion's recipe is found: its ingredients come then. */}
          {day.ingredients.length > 0 && recipeSearch !== "afterSuggest" && (
            <IngredientList
              key={day.ingredients.map((item) => `${item.name}:${item.onList}`).join("|")}
              ingredients={day.ingredients}
              dish={day.dish}
              servings={day.recipe?.servings ?? null}
              open={!!day.recipe}
              inventory={inventory}
              inventoryHref={inventoryHref}
              showOffers={showOffers}
              disabled={isBusy}
              onAdd={onAddToList}
            />
          )}


          {/* One row: the dish's icons (Lav mad opens from the recipe). */}
          <div className="flex flex-wrap items-center gap-1">

            {/* A recipe chosen: choose another yourself, or let Claude suggest a new dish. */}
            {dish && day.recipe && (
              <div className="flex items-stretch rounded-lg ring-1 ring-stone-300">
                <Link
                  href={`/recipes?til=${day.date}`}
                  className="flex min-h-10 items-center gap-1.5 rounded-l-lg px-3 text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  <BookIcon />
                  {strings.meals.chooseNewRecipe}
                </Link>
                <span aria-hidden className="w-px bg-stone-300" />
                <button
                  type="button"
                  onClick={isSuggesting ? onStopSuggest : onSuggest}
                  disabled={(anyBusy && !isSuggesting) || homeCount === 0}
                  aria-label={isSuggesting ? `${strings.meals.newSuggestion}, ${strings.ai.stopHint}` : strings.meals.newSuggestion}
                  title={strings.meals.newSuggestion}
                  className={`relative flex min-h-10 items-center gap-1.5 rounded-r-lg px-3 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 ${
                    isSuggesting ? "ai-busy" : ""
                  }`}
                >
                  <SparkleIcon />
                  {strings.meals.automatic}
                </button>
              </div>
            )}
            {/* Nothing yet: Foreslå ret, and the time to cook in, which it goes by. */}
            {!dish && (
              <div className="flex items-stretch rounded-lg ring-1 ring-stone-300">
                <button
                  type="button"
                  onClick={isSuggesting ? onStopSuggest : onSuggest}
                  disabled={(anyBusy && !isSuggesting) || homeCount === 0}
                  aria-label={isSuggesting ? `${strings.meals.suggestOne}, ${strings.ai.stopHint}` : undefined}
                  className={`relative flex min-h-10 items-center gap-1.5 rounded-l-lg px-3 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 ${
                    isSuggesting ? "ai-busy" : ""
                  }`}
                >
                  <SparkleIcon />
                  {strings.meals.suggestOne}
                </button>
                <span aria-hidden className="w-px bg-stone-300" />
                {timeSelect}
              </div>
            )}
            {/* Right after Foreslå ret: the recipe is still being found, as part of the suggestion. */}
            {dish && !day.recipe && recipeSearch === "afterSuggest" && (
              <button
                type="button"
                onClick={onStopRecipe}
                aria-label={`${strings.meals.findingRecipe}, ${strings.ai.stopHint}`}
                className="ai-busy relative flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300"
              >
                <SparkleIcon />
                {strings.meals.findingRecipeAfterSuggest}
              </button>
            )}
            {/* A dish without a recipe: Claude finds one for it (the field's search icon chooses a saved one). */}
            {dish && !day.recipe && recipeSearch !== "afterSuggest" && (
              <div className="flex items-stretch rounded-lg ring-1 ring-stone-300">
                <button
                  type="button"
                  // Not via the field's blur: a dish typed but not saved is saved first, then searched.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={recipeSearch === "searching" ? onStopRecipe : unsaved ? () => onSaveAndFind(dish) : onFindRecipe}
                  disabled={anyBusy && recipeSearch !== "searching"}
                  aria-label={
                    recipeSearch === "searching" ? `${strings.meals.findingRecipe}, ${strings.ai.stopHint}` : strings.meals.findRecipeAuto
                  }
                  title={strings.meals.findRecipeAuto}
                  className={`relative flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 ${
                    recipeSearch === "searching" ? "ai-busy" : ""
                  }`}
                >
                  <BookIcon ai />
                  {strings.meals.findRecipe}
                </button>
              </div>
            )}
          </div>
          {day.dish && !day.recipe && recipeSearch === "notFound" && (
            <p className="-mt-2 text-right text-xs text-stone-500">
              {strings.meals.noRecipe}{" "}
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(`opskrift ${day.dish}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-stone-300 underline-offset-2"
              >
                {strings.meals.searchYourself}
              </a>
            </p>
          )}
        </>
      )}
      </Fold>

    </section>
  );
}



/**
 * The day's dish as the link to its recipe in the app (its source is linked only from there),
 * in the dish field's size and place.
 */
function RecipeLink({ recipe, dish }: { recipe: MealRecipe; dish: string }) {
  const icon = (
    <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 fill-none stroke-current stroke-[1.6] opacity-80">
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5v-12ZM4 16.5A1.5 1.5 0 0 0 5.5 18H16" />
    </svg>
  );
  const className = "flex min-w-0 items-start gap-2 rounded-2xl px-3 py-2 text-lg leading-snug font-semibold text-stone-900";
  // Every recipe found is saved, so a web address here is only left from before: no link out.
  if (!isOwnRecipe(recipe.url)) {
    return (
      <p className={className}>
        {icon}
        <span className="min-w-0">{dish}</span>
      </p>
    );
  }
  return (
    <Link href={recipe.url} title={recipe.title} className={`${className} hover:bg-stone-50/60 hover:text-lilac`}>
      {icon}
      <span className="min-w-0">{dish}</span>
    </Link>
  );
}

/** A magnifying glass: search the saved recipes. */
function SearchIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-current stroke-2" strokeLinecap="round">
      <circle cx="8.5" cy="8.5" r="5" />
      <path d="M12.5 12.5L17 17" />
    </svg>
  );
}

/** A day with a change, as the server makes it: a new dish has none of the old one's description, ingredients or recipe. */
function withPatch(day: MealDayDto, patch: Parameters<typeof saveMealDay>[1]): MealDayDto {
  const next = { ...day, ...patch } as MealDayDto;
  const dishChanged = patch.dish !== undefined && patch.dish.trim() !== day.dish;
  return dishChanged ? { ...next, dish: patch.dish!.trim(), description: "", ingredients: [], recipe: null } : next;
}

/** `ai`: in the rainbow, on a button that asks Claude. */
function BookIcon({ ai = false }: { ai?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      className={`size-4 shrink-0 fill-none stroke-current stroke-[1.6] ${ai ? "ai-icon" : "opacity-70"}`}
    >
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5v-12ZM4 16.5A1.5 1.5 0 0 0 5.5 18H16" />
    </svg>
  );
}

/**
 * The day's ingredients with checkboxes. Offers, when turned on, are shown on the ingredient they belong to.
 */
function IngredientList({
  ingredients,
  dish,
  servings,
  open,
  inventory,
  inventoryHref,
  showOffers,
  disabled,
  onAdd,
}: {
  ingredients: MealIngredient[];
  dish: string;
  /** "4 personer" from the recipe: amounts follow the number chosen (shared with Lav mad). */
  servings: string | null;
  /** Folded open from the start: when a recipe is chosen. */
  open: boolean;
  /** The inventory lists' items (see inventoryWords): what is at home starts unchecked. */
  inventory: string[][];
  inventoryHref: string;
  showOffers: boolean;
  disabled: boolean;
  onAdd: (names: string[]) => void;
}) {
  const id = useId();
  // What the family has at home is marked, and not bought again.
  const have = new Set(ingredients.filter((item) => haveIngredient(item.name, inventory)).map((item) => item.name));
  // Everything else starts out chosen. Once some are on the list, the rest were left out on purpose.
  const [chosen, setChosen] = useState(() =>
    ingredients.some((item) => item.onList)
      ? new Set<string>()
      : new Set(ingredients.filter((item) => !have.has(item.name)).map((item) => item.name)),
  );
  const remaining = ingredients.filter((item) => !item.onList);
  const baseServings = parseServings(servings);
  const [count, setCount] = useServings(dish, baseServings);
  const factor = baseServings && count ? count / baseServings : 1;

  function toggle(name: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  return (
    <Foldable title={strings.meals.ingredientsTitle} note={String(ingredients.length)} defaultOpen={open}>
    <fieldset>
      <legend className="sr-only">{strings.meals.ingredientsLegend}</legend>
      <div className="mb-2 flex items-center justify-between gap-3">
        {baseServings && count ? (
          <ServingsStepper count={count} base={baseServings} onChange={setCount} />
        ) : (
          <span />
        )}
        {remaining.length > 1 && (
          <button
            type="button"
            onClick={() =>
              setChosen(
                chosen.size === remaining.length
                  ? new Set()
                  : new Set(remaining.map((item) => item.name)),
              )
            }
            className="text-xs font-medium text-stone-500 hover:text-stone-900"
          >
            {chosen.size === remaining.length ? strings.meals.chooseNone : strings.meals.chooseAll}
          </button>
        )}
      </div>
      {/* A full list to cook from: names never fade. The right edge says what is on the shopping list. */}
      <ul className="divide-y divide-stone-200/70">
        {ingredients.map((item, index) => {
          const inputId = `${id}-${index}`;
          const isChosen = !item.onList && chosen.has(item.name);
          const name = item.name.charAt(0).toLocaleUpperCase("da-DK") + item.name.slice(1);
          return (
            <li key={item.name}>
              <label
                htmlFor={inputId}
                className={`flex min-h-11 items-center gap-3 py-2 select-none ${item.onList ? "" : "cursor-pointer"}`}
              >
                <span aria-hidden className="w-6 shrink-0 text-center text-lg leading-none">
                  {item.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.95rem] text-stone-900">
                    {name}
                    {have.has(item.name) && !item.onList && (
                      <span className="ml-2 rounded-full bg-lilac/15 px-2 py-0.5 align-middle text-xs font-medium text-lilac">
                        {strings.meals.haveIt}
                      </span>
                    )}
                  </span>
                  {showOffers && item.offer && (
                    <span
                      className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-900"
                      title={`${storeName(item.offer.storeId)}: ${item.offer.heading}${item.offer.quantity ? ` (${item.offer.quantity})` : ""}`}
                    >
                      <StoreIcon storeId={item.offer.storeId} size={16} />
                      {strings.meals.offerAt(storeName(item.offer.storeId), formatPrice(item.offer.priceOre))}
                    </span>
                  )}
                </span>
                {item.amount && (
                  <span className="shrink-0 text-sm text-stone-500 tabular-nums">{scaleAmount(item.amount, factor)}</span>
                )}
                <input
                  id={inputId}
                  type="checkbox"
                  checked={item.onList || isChosen}
                  disabled={item.onList || disabled}
                  onChange={() => toggle(item.name)}
                  aria-label={item.onList ? `${name}: ${strings.meals.onList}` : strings.meals.chooseForList(name)}
                  className="peer sr-only"
                />
                {item.onList ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-mint/15 px-2 py-1 text-xs font-medium text-mint">
                    <CheckIcon />
                    {strings.meals.onListBadge}
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full ring-2 transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lilac ${
                      isChosen ? "bg-lilac text-night ring-lilac" : "ring-stone-300"
                    }`}
                  >
                    {isChosen && <CheckIcon />}
                  </span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center justify-between gap-3">
        {remaining.length > 0 ? (
          <button
            type="button"
            onClick={() => onAdd(remaining.filter((item) => chosen.has(item.name)).map((item) => item.name))}
            disabled={disabled || chosen.size === 0}
            className="rounded-lg bg-stone-900 px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {strings.meals.addChosen(chosen.size)}
          </button>
        ) : (
          <span />
        )}
        <Link
          href={inventoryHref}
          aria-label={strings.lists.types.inventory}
          title={strings.lists.types.inventory}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-600 hover:text-stone-900"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinejoin="round">
            <path d="M3 8l9-5 9 5v8l-9 5-9-5z" />
            <path d="M3 8l9 5 9-5M12 13v8" />
          </svg>
        </Link>
      </div>
    </fieldset>
    </Foldable>
  );
}

/** "valdemarsro.dk" for a recipe's address. */

function CheckIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-3.5 fill-none stroke-current stroke-[2.5]">
      <path d="M5 10.5l3.5 3.5L15 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A section with a heading that folds it open and shut. */
function Foldable({
  title,
  note,
  defaultOpen = false,
  children,
}: {
  title: string;
  note?: string | null;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    // Hangs on the line left of the description, each title marked by a dot on it.
    <details open={defaultOpen} className="group -mt-3 ml-[9px] border-l-2 border-lilac/40 pl-[17px]">
      <summary className="relative flex min-h-11 cursor-pointer list-none items-center gap-2 select-none hover:text-stone-900 [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className="absolute top-1/2 -left-[22px] size-2 -translate-y-1/2 rounded-full bg-lilac"
        />
        <span className="font-medium">{title}</span>
        {note && <span className="text-sm text-stone-500">{note}</span>}
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="ml-auto size-4 fill-none stroke-stone-500 stroke-2 transition group-open:rotate-180"
        >
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="pt-1 pb-2">{children}</div>
    </details>
  );
}


/** The dish name, editable in place. Saved on Enter or when the field loses focus. */
function DishInput({
  value,
  label,
  disabled,
  onSave,
  onClear,
  onDraft,
  recipesHref,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onSave: (dish: string) => Promise<void> | void;
  /** The small cross in the field: clears the day. */
  onClear: () => void;
  /** While typing: what the field says, so the buttons under it can follow at once. */
  onDraft: (text: string) => void;
  /** The saved recipes to choose from, searching for what the field says. */
  recipesHref: (text: string) => string;
}) {
  const [draft, setDraftState] = useState(value);
  const router = useRouter();
  // Enter saves and opens the search itself: the blur that follows doesn't save again.
  const leaving = useRef(false);
  const setDraft = (text: string) => {
    setDraftState(text);
    onDraft(text);
  };
  // A textarea that grows with the text, so a long dish wraps instead of being cut off.
  // It is still one line of text: Enter saves.
  return (
    // The field's frame holds the name and its cross only, not the description under it.
    <div className="flex w-full items-center rounded-2xl ring-1 ring-transparent transition hover:bg-stone-50/60 focus-within:bg-stone-50 focus-within:ring-lilac/60">
    <textarea
      rows={1}
      value={draft}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onBlur={() => {
        if (!leaving.current && draft.trim() !== value) void onSave(draft.trim());
      }}
      onKeyDown={(event) => {
        // Enter: what is written is saved, then the saved recipes are searched for it.
        if (event.key === "Enter") {
          event.preventDefault();
          if (leaving.current) return;
          leaving.current = true;
          const text = draft.trim();
          void Promise.resolve(text !== value ? onSave(text) : undefined).finally(() => router.push(recipesHref(text)));
        }
        if (event.key === "Escape") setDraft(value);
      }}
      disabled={disabled}
      maxLength={120}
      enterKeyHint="search"
      placeholder={strings.meals.dishPlaceholder}
      aria-label={label}
      className="block field-sizing-content min-w-0 flex-1 resize-none rounded-2xl bg-transparent px-3 py-2 text-lg leading-snug font-semibold outline-none placeholder:font-normal placeholder:text-stone-400 disabled:opacity-60"
    />
    {/* Its room is kept while the field is empty, so typing the first letter doesn't move the text. */}
    <button
        type="button"
        // Not via blur: the field would save what was typed first.
        onMouseDown={(event) => event.preventDefault()}
        aria-hidden={draft ? undefined : true}
        tabIndex={draft ? undefined : -1}
        onClick={() => {
          if (value) onClear();
          else setDraft("");
        }}
        disabled={disabled}
        aria-label={strings.meals.clear}
        title={strings.meals.clear}
        className={`flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-50 ${draft ? "" : "invisible"}`}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
          <path d="M6 6l8 8M14 6l-8 8" strokeLinecap="round" />
        </svg>
      </button>
      {/* Choose one of the saved recipes, searching for what is written (saved first, by blur). */}
      <Link
        href={recipesHref(draft)}
        aria-label={strings.meals.searchRecipes}
        title={strings.meals.searchRecipes}
        className="mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800"
      >
        <SearchIcon />
      </Link>
    </div>
  );
}


function SparkleIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`ai-icon size-4 fill-current ${className}`}>
      <path d="M10 2l1.8 4.7L16.5 8.5l-4.7 1.8L10 15l-1.8-4.7L3.5 8.5l4.7-1.8zM15.5 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

/**
 * Who is home for dinner: "Alle", or the ones home as overlapping circles. A tap opens a
 * small menu to tick people on and off.
 */
function HomePicker({
  family,
  absentIds,
  onToggle,
}: {
  family: Member[];
  absentIds: string[];
  onToggle: (memberId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // Opens upwards when there is no room below, above the tab bar at the bottom of the screen.
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const home = family.filter((member) => !absentIds.includes(member.id));
  const summary =
    home.length === family.length
      ? strings.meals.everyone
      : home.length === 0
        ? strings.meals.nobody
        : home.map((member) => member.name).join(", ");

  // Closes on a tap outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative flex shrink-0 items-center">
      <button
        type="button"
        onClick={(event) => {
          const below = window.innerHeight - event.currentTarget.getBoundingClientRect().bottom;
          setUp(below < family.length * 48 + 110);
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${strings.meals.home}: ${summary}`}
        className="flex min-h-9 items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-sm font-medium ring-1 ring-[rgba(255,255,255,0.12)] hover:ring-lilac/60"
      >
        {home.length === 0 ? (
          <span className="px-1.5">{summary}</span>
        ) : (
          <span className="flex -space-x-2">
            {home.map((member) => (
              <span key={member.id} className="rounded-full ring-2 ring-night">
                <Avatar name={member.name} color={member.color} size="sm" />
              </span>
            ))}
          </span>
        )}
        <svg aria-hidden viewBox="0 0 20 20" className={`size-3.5 fill-none stroke-current stroke-2 opacity-60 transition ${open ? "rotate-180" : ""}`}>
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div
          id={menuId}
          role="group"
          aria-label={strings.meals.home}
          className={`absolute right-0 z-20 min-w-48 rounded-2xl bg-night p-1.5 shadow-xl ring-1 ring-[rgba(255,255,255,0.14)] ${up ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
        >
          {family.map((member) => {
            const isHome = !absentIds.includes(member.id);
            return (
              <label
                key={member.id}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-sm hover:bg-stone-100"
              >
                <input
                  type="checkbox"
                  checked={isHome}
                  onChange={() => onToggle(member.id)}
                  className="size-4.5 accent-lilac"
                />
                <Avatar name={member.name} color={isHome ? member.color : "#5b6787"} size="sm" />
                <span className={isHome ? "" : "text-stone-500"}>{member.name}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A recipe search under way, or how the last one ended. */
/** afterSuggest: searching right after Foreslå ret, shown as one step with it. */
type RecipeSearch = "searching" | "afterSuggest" | "notFound" | "noOther";
