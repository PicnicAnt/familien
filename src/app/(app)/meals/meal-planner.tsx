"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ServingsStepper, useServings } from "@/components/servings-stepper";
import { parseServings, scaleAmount } from "@/lib/servings";
import { cancelAiWork } from "@/lib/ai-cancel";
import { Avatar } from "@/components/avatar";
import { addDaysIso, formatWeekday } from "@/lib/dates";
import type { DayEvent } from "@/lib/day-events";
import {
  COOKING_TIMES,
  type CookingTime,
  type MealDayDto,
  type MealIngredient,
  type MealRecipe,
  isOwnRecipe,
} from "@/lib/meal-types";
import { formatPrice, storeName } from "@/lib/stores";
import { StoreIcon } from "@/components/store-icon";
import { strings } from "@/lib/strings";
import {
  addIngredientsToShoppingList,
  clearMealDay,
  findMealRecipe,
  saveMealDay,
  suggestMeals,
} from "./actions";
import { saveRecipeFromDay } from "../recipes/actions";

type Member = { id: string; name: string; color: string };

const SHOW_OFFERS_KEY = "offers:meals";

/** As dishKey in src/lib/recipes.ts: how a saved recipe is matched to a dish. */
const dishKey = (dish: string) => dish.trim().toLocaleLowerCase("da-DK");

export function MealPlanner({
  today,
  initialDays,
  events,
  family,
  savedRecipes,
}: {
  today: string;
  /** Saved recipes' ids by dishKey. */
  savedRecipes: Record<string, string>;
  initialDays: MealDayDto[];
  /** Calendar events per day ("YYYY-MM-DD"). */
  events: Record<string, DayEvent[]>;
  family: Member[];
}) {
  const [days, setDays] = useState(initialDays);
  const [saved, setSaved] = useState(savedRecipes);
  // A fresh copy of the page (see RefreshIfStale) brings newer days.
  const [shownInitial, setShownInitial] = useState(initialDays);
  if (initialDays !== shownInitial) {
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

  function findRecipes(fresh: MealDayDto[], another = false) {
    for (const day of fresh) {
      if (!day.dish || (!another && day.recipe && day.recipe.steps.length > 0)) continue;
      const key = `recipe:${day.date}`;
      const token = crypto.randomUUID();
      workTokens.current.set(key, token);
      setRecipeState(day.date, "searching");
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

  function update(date: string, patch: Parameters<typeof saveMealDay>[1]) {
    setDays((current) => current.map((day) => (day.date === date ? { ...day, ...patch } : day)));
    void run([date], async () => [await saveMealDay(date, patch)]);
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

  function suggest(dates: string[]) {
    if (dates.length === 0) {
      setMessage(strings.meals.nothingToSuggest);
      return;
    }
    const token = crypto.randomUUID();
    for (const date of dates) workTokens.current.set(`suggest:${date}`, token);
    setSuggesting((current) => new Set([...current, ...dates]));
    void run(dates, async () => {
      try {
        await flushHome(dates);
        const result = await suggestMeals(dates, token);
        // Stopped meanwhile: the answer is not shown (nor saved on the server).
        if (!dates.some((date) => isCurrent(`suggest:${date}`, token))) return null;
        for (const date of dates) if (isCurrent(`suggest:${date}`, token)) workTokens.current.delete(`suggest:${date}`);
        if (!result.ok) {
          setMessage(strings.meals.suggestError);
          return null;
        }
        findRecipes(result.days);
        return result.days;
      } finally {
        setSuggesting((current) => new Set([...current].filter((date) => !dates.includes(date))));
      }
    });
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
              day={day}
              label={dayLabel(day.date, today)}
              defaultOpen={day.date === today}
              events={events[day.date] ?? []}
              family={family}
              isBusy={busy.has(day.date)}
              isSuggesting={suggesting.has(day.date)}
              anyBusy={busy.size > 0}
              showOffers={showOffers}
              savedRecipeId={saved[dishKey(day.dish)] ?? null}
              onRecipeSaved={(id) => setSaved((current) => ({ ...current, [dishKey(day.dish)]: id }))}
              onChange={(patch) => update(day.date, patch)}
              onAbsentChange={(ids) => setAbsent(day.date, ids)}
              onSuggest={() => suggest([day.date])}
              onStopSuggest={() => stopSuggest([day.date])}
              onStopRecipe={() => stopRecipe(day.date)}
              recipeSearch={recipeSearch.get(day.date) ?? null}
              onFindRecipe={() => findRecipes([day])}
              onAnotherRecipe={() => findRecipes([day], true)}
              onClear={() => void run([day.date], async () => [await clearMealDay(day.date)])}
              onAddToList={(names) =>
                void run([day.date], async () => [
                  await addIngredientsToShoppingList(day.date, names),
                ])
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
  day,
  label,
  defaultOpen,
  events,
  family,
  isBusy,
  isSuggesting,
  anyBusy,
  showOffers,
  savedRecipeId,
  onRecipeSaved,
  onChange,
  onAbsentChange,
  onSuggest,
  onStopSuggest,
  onStopRecipe,
  recipeSearch,
  onFindRecipe,
  onAnotherRecipe,
  onClear,
  onAddToList,
}: {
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
  savedRecipeId: string | null;
  onRecipeSaved: (id: string) => void;
  onChange: (patch: Parameters<typeof saveMealDay>[1]) => void;
  onAbsentChange: (absentMemberIds: string[]) => void;
  onSuggest: () => void;
  onStopSuggest: () => void;
  onStopRecipe: () => void;
  recipeSearch: RecipeSearch | null;
  onFindRecipe: () => void;
  onAnotherRecipe: () => void;
  onClear: () => void;
  onAddToList: (names: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const noCooking = day.cookingTime === "none";
  const homeCount = family.filter((member) => !day.absentMemberIds.includes(member.id)).length;

  function toggleMember(memberId: string) {
    const absent = day.absentMemberIds.includes(memberId)
      ? day.absentMemberIds.filter((entry) => entry !== memberId)
      : [...day.absentMemberIds, memberId];
    onAbsentChange(absent);
  }

  const timeSelect = (
    <select
      value={day.cookingTime}
      onChange={(event) => onChange({ cookingTime: event.target.value as CookingTime })}
      aria-label={strings.meals.cookingTime}
      // A little tighter than other dropdowns, so the bin fits on the line on a phone.
      style={{ paddingRight: "1.7rem", backgroundPosition: "right 0.45rem center" }}
      className="rounded-lg bg-transparent py-2 pl-2.5 text-sm text-stone-700 outline-none focus-visible:ring-2 focus-visible:ring-lilac"
    >
      {COOKING_TIMES.map((time) => (
        <option key={time} value={time}>
          {strings.meals.cookingTimes[time]}
        </option>
      ))}
    </select>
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
                <span className={`block truncate text-sm font-normal ${day.dish ? "text-stone-700" : "text-stone-500"} ${isBusy ? "animate-pulse" : ""}`}>
                  {isBusy && !day.dish
                    ? strings.meals.suggesting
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

      {open && (
      <div id={`${id}-body`} className="space-y-3">
      {events.length > 0 && <DayEvents events={events} />}


      {noCooking ? (
        // The choice says it all: "Ingen madlavning".
        <div className="w-fit rounded-lg ring-1 ring-stone-300">{timeSelect}</div>
      ) : (
        <>
          {/* The dish and its description, as one. */}
          <div className="-mx-3">
            <div className="flex items-start gap-2 pr-3">
              <div className="min-w-0 flex-1">
                <DishInput
                  key={day.dish}
                  value={day.dish}
                  label={strings.meals.dishLabel(label)}
                  disabled={isBusy}
                  onSave={(dish) => onChange({ dish })}
                  // With a recipe found there is more to lose, so it asks first.
                  onClear={() => {
                    if (!day.recipe || window.confirm(strings.meals.confirmClear(day.dish))) onClear();
                  }}
                />
              </div>
              {day.recipe && (
                <div className="shrink-0 pt-1.5">
                  <RecipeLine recipe={day.recipe} />
                </div>
              )}
              {/* No dish yet: to the recipes, where "Vælg" puts one on this day and comes back. */}
              {!day.dish && (
                <div className="shrink-0 pt-1.5">
                  <Link
                    href={`/recipes?til=${day.date}`}
                    className="flex min-h-9 items-center gap-1.5 rounded-full bg-night/60 px-3 text-xs font-medium text-stone-800 hover:bg-stone-100"
                  >
                    <BookIcon />
                    {strings.meals.chooseRecipe}
                  </Link>
                </div>
              )}
            </div>
            {day.description && (
              <p className="mx-3 -mt-0.5 border-l-2 border-lilac/40 pt-0.5 pb-3 pl-3.5 text-[0.9rem] leading-relaxed text-stone-500 italic">
                {day.description}
              </p>
            )}
          </div>

          {isBusy && !day.dish && (
            <p className="animate-pulse text-sm text-stone-500">{strings.meals.suggesting}</p>
          )}


          {day.ingredients.length > 0 && (
            <IngredientList
              key={day.ingredients.map((item) => `${item.name}:${item.onList}`).join("|")}
              ingredients={day.ingredients}
              dish={day.dish}
              servings={day.recipe?.servings ?? null}
              showOffers={showOffers}
              disabled={isBusy}
              onAdd={onAddToList}
            />
          )}

          {/* Only with steps to show: a recipe without them is just the link by the dish. */}
          {day.recipe && day.recipe.steps.length > 0 && (
            <RecipeSteps
              recipe={day.recipe}
              disabled={isBusy}
              search={recipeSearch}
              onAnother={onAnotherRecipe}
              onStop={onStopRecipe}
            />
          )}

          {/* One row: Lav mad, the one big button, then the dish's icons. */}
          <div className="flex flex-wrap items-center gap-1">
            {/* The time decides what is suggested, so the two sit together, only before there is a dish. */}
            {!day.dish && (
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

            {day.dish && (day.ingredients.length > 0 || day.recipe) && (
              <Link
                href={`/meals/${day.date}/cook`}
                aria-label={strings.meals.cook.openFor(day.dish)}
                className="flex min-h-10 items-center gap-1.5 rounded-lg bg-lilac px-3 text-sm font-semibold text-night hover:bg-lilac/90"
              >
                <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[1.8]">
                  <path d="M3 9h14M4.5 9v5.5a2 2 0 002 2h7a2 2 0 002-2V9M7 6.5c0-1 .8-1.2.8-2.2M10 6.5c0-1 .8-1.2.8-2.2M13 6.5c0-1 .8-1.2.8-2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {strings.meals.cook.open}
              </Link>
            )}
            {day.dish && (
              <button
                type="button"
                onClick={isSuggesting ? onStopSuggest : onSuggest}
                disabled={(anyBusy && !isSuggesting) || homeCount === 0}
                aria-label={isSuggesting ? `${strings.meals.newSuggestion}, ${strings.ai.stopHint}` : strings.meals.newSuggestion}
                title={strings.meals.newSuggestion}
                className={`relative ml-auto flex size-11 items-center justify-center rounded-lg hover:bg-stone-100 disabled:opacity-50 ${
                  isSuggesting ? "ai-busy" : ""
                }`}
              >
                <RenewIcon />
              </button>
            )}
            {day.dish && !day.recipe && (
              <FindRecipeButton
                dish={day.dish}
                search={recipeSearch}
                disabled={isBusy}
                onFind={onFindRecipe}
                onStop={onStopRecipe}
              />
            )}
            {day.dish && (
              <SaveRecipeButton
                date={day.date}
                dish={day.dish}
                savedId={savedRecipeId}
                disabled={isBusy}
                onSaved={onRecipeSaved}
              />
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
      </div>
      )}
    </section>
  );
}

/**
 * "Gem opskrift": keeps the day's dish, ingredients and recipe on the recipes page. A filled
 * bookmark when the dish is saved; a tap then saves it again (with today's ingredients).
 */
function SaveRecipeButton({
  date,
  dish,
  savedId,
  disabled,
  onSaved,
}: {
  date: string;
  dish: string;
  savedId: string | null;
  disabled: boolean;
  onSaved: (id: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const router = useRouter();
  const t = strings.recipes;

  async function save() {
    setSaving(true);
    setStatus("");
    const result = await saveRecipeFromDay(date).catch(() => ({ error: true }) as const);
    setSaving(false);
    if ("id" in result) {
      onSaved(result.id);
      setStatus(t.saved);
      // Straight to the recipe, to see it and change it.
      router.push(`/recipes/${result.id}`);
    } else {
      setStatus(t.saveFailed);
      window.alert(t.saveFailed);
    }
  }

  const label = savedId ? t.savedFor(dish) : t.saveFor(dish);
  return (
    <button
      type="button"
      onClick={save}
      disabled={disabled || saving}
      aria-label={label}
      title={savedId ? t.saved : t.save}
      className={`flex size-11 items-center justify-center rounded-lg hover:bg-stone-100 disabled:opacity-50 ${
        savedId ? "text-lilac" : "text-stone-500 hover:text-stone-800"
      } ${saving ? "animate-pulse" : ""}`}
    >
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className={`size-6 stroke-current stroke-[1.5] ${savedId ? "fill-current" : "fill-none"}`}
      >
        <path d="M5.5 3.5h9a1 1 0 0 1 1 1v12l-5.5-3.5-5.5 3.5v-12a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
      </svg>
      <span className="sr-only" aria-live="polite">
        {status}
      </span>
    </button>
  );
}

/** The recipe link, or a way to find one. */
function RecipeLine({ recipe }: { recipe: NonNullable<MealDayDto["recipe"]> }) {
  const t = strings.meals;
  if (isOwnRecipe(recipe.url)) {
    return (
      <Link
        href={recipe.url}
        title={recipe.title}
        className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium bg-night/60 text-stone-800 hover:bg-stone-100"
      >
        <BookIcon />
        {t.ownRecipe}
      </Link>
    );
  }
  {
    const site = siteName(recipe.url);
    return (
      <a
        href={recipe.url}
        target="_blank"
        rel="noopener noreferrer"
        title={recipe.title}
        aria-label={`${recipe.title}, ${site} ${t.opensInNewTab}`}
        className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium bg-night/60 text-stone-800 hover:bg-stone-100"
      >
        <BookIcon />
        {site}
      </a>
    );
  }
}

/** "Find opskrift" as a rainbow icon by the dish's other buttons; a tap while it looks stops it. */
function FindRecipeButton({
  search,
  disabled,
  onFind,
  onStop,
}: {
  dish: string;
  search: RecipeSearch | null;
  disabled: boolean;
  onFind: () => void;
  onStop: () => void;
}) {
  const t = strings.meals;
  const searching = search === "searching";
  const label = searching ? t.findingRecipe : search === "notFound" ? `${t.findRecipe}: ${t.findRecipeAgain}` : t.findRecipe;
  return (
    <button
      type="button"
      onClick={searching ? onStop : onFind}
      disabled={disabled && !searching}
      aria-label={searching ? `${label}, ${strings.ai.stopHint}` : label}
      title={label}
      className={`relative flex size-11 items-center justify-center rounded-lg hover:bg-stone-100 disabled:opacity-50 ${searching ? "ai-busy" : ""}`}
    >
      <FindBookIcon />
    </button>
  );
}

/** "Find opskrift": a book with a magnifying glass, in the rainbow. */
function FindBookIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-6 shrink-0 fill-none stroke-current stroke-[1.6]" strokeLinecap="round">
      <path d="M3.5 15.5v-11A1.5 1.5 0 0 1 5 3h9.5v6M3.5 15.5A1.5 1.5 0 0 0 5 17h4M3.5 15.5A1.5 1.5 0 0 1 5 14h4" strokeLinejoin="round" />
      <circle cx="13.8" cy="13.3" r="2.8" />
      <path d="M15.9 15.4l2.1 2.1" />
    </svg>
  );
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
  showOffers,
  disabled,
  onAdd,
}: {
  ingredients: MealIngredient[];
  dish: string;
  /** "4 personer" from the recipe: amounts follow the number chosen (shared with Lav mad). */
  servings: string | null;
  showOffers: boolean;
  disabled: boolean;
  onAdd: (names: string[]) => void;
}) {
  const id = useId();
  // Everything starts out chosen. Once some are on the list, the rest were left out on purpose.
  const [chosen, setChosen] = useState(() =>
    ingredients.some((item) => item.onList)
      ? new Set<string>()
      : new Set(ingredients.map((item) => item.name)),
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
    <Foldable title={strings.meals.ingredientsTitle} note={String(ingredients.length)}>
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
                  <span className="block text-[0.95rem] text-stone-900">{name}</span>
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
      {remaining.length > 0 && (
        <button
          type="button"
          onClick={() => onAdd(remaining.filter((item) => chosen.has(item.name)).map((item) => item.name))}
          disabled={disabled || chosen.size === 0}
          className="mt-3 rounded-lg bg-stone-900 px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {strings.meals.addChosen(chosen.size)}
        </button>
      )}
    </fieldset>
    </Foldable>
  );
}

/** "valdemarsro.dk" for a recipe's address. */
/** A recipe search under way, or how the last one ended. */
type RecipeSearch = "searching" | "notFound" | "noOther";

function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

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
    <details open={defaultOpen} className="group -mt-3 border-l-2 border-lilac/40 pl-3.5">
      <summary className="relative flex min-h-11 cursor-pointer list-none items-center gap-2 select-none hover:text-stone-900 [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className="absolute top-1/2 -left-[19px] size-2 -translate-y-1/2 rounded-full bg-lilac"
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

/** The recipe's method, to read in the app, with a link to the original. */
function RecipeSteps({
  recipe,
  disabled,
  search,
  onAnother,
  onStop,
}: {
  recipe: MealRecipe;
  disabled: boolean;
  search: RecipeSearch | null;
  onAnother: () => void;
  onStop: () => void;
}) {
  const searching = search === "searching";
  return (
    <Foldable title={strings.meals.recipeTitle} note={recipe.servings}>
      <ol className="space-y-3">
        {recipe.steps.map((step, index) => (
          <li key={index} className="flex gap-3 text-[0.95rem] leading-relaxed text-stone-700">
            <span
              aria-hidden
              className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-600"
            >
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
      {!isOwnRecipe(recipe.url) && (
        <a
          href={recipe.url}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-sm text-stone-500 underline decoration-stone-400 underline-offset-2 hover:text-stone-800"
        >
          {strings.meals.recipeSource(siteName(recipe.url))}
          <span className="sr-only"> {strings.meals.opensInNewTab}</span>
        </a>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={searching ? onStop : onAnother}
          disabled={disabled && !searching}
          aria-label={searching ? `${strings.meals.findingRecipeShort} ${strings.ai.stopHint}` : undefined}
          className={`relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-50 ${
            searching ? "ai-busy" : ""
          }`}
        >
          <SparkleIcon />
          {searching ? strings.meals.findingRecipeShort : strings.meals.anotherRecipe}
        </button>
        {search === "noOther" && (
          <span className="text-sm text-stone-500" role="status">
            {strings.meals.noOtherRecipe}
          </span>
        )}
      </div>
    </Foldable>
  );
}

/** The dish name, editable in place. Saved on Enter or when the field loses focus. */
function DishInput({
  value,
  label,
  disabled,
  onSave,
  onClear,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onSave: (dish: string) => void;
  /** The small cross in the field: clears the day. */
  onClear: () => void;
}) {
  const [draft, setDraft] = useState(value);
  // A textarea that grows with the text, so a long dish wraps instead of being cut off.
  // It is still one line of text: Enter saves.
  return (
    // The field's frame holds the name and its cross only, not the description under it.
    <div className="flex w-fit max-w-full items-start rounded-2xl ring-1 ring-transparent transition hover:bg-stone-50/60 focus-within:bg-stone-50 focus-within:ring-lilac/60">
    <textarea
      rows={1}
      value={draft}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onBlur={() => {
        if (draft.trim() !== value) onSave(draft.trim());
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") setDraft(value);
      }}
      disabled={disabled}
      maxLength={120}
      enterKeyHint="done"
      placeholder={strings.meals.dishPlaceholder}
      aria-label={label}
      className="block field-sizing-content min-w-0 max-w-full resize-none rounded-2xl bg-transparent px-3 py-2 text-lg leading-snug font-semibold outline-none placeholder:font-normal placeholder:text-stone-400 disabled:opacity-60"
    />
    {draft && (
      <button
        type="button"
        // Not via blur: the field would save what was typed first.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (value) onClear();
          else setDraft("");
        }}
        disabled={disabled}
        aria-label={strings.meals.clear}
        title={strings.meals.clear}
        className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-50"
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
          <path d="M6 6l8 8M14 6l-8 8" strokeLinecap="round" />
        </svg>
      </button>
    )}
    </div>
  );
}

/** "Nyt forslag": round arrows in the rainbow, for asking Claude for another dish. */
function RenewIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-6 fill-none stroke-current stroke-[1.6]">
      <path d="M16 10a6 6 0 1 1-1.76-4.24M16 3.5v2.8h-2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
