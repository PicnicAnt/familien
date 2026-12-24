"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { RecipeVoice } from "@/app/(app)/recipes/[id]/recipe-voice";
import { ServingsStepper, useServings } from "@/components/servings-stepper";
import { formatWeekday } from "@/lib/dates";
import type { MealRecipe } from "@/lib/meal-types";
import { servingsText, type RecipeDraft } from "@/lib/recipe-draft";
import { parseServings, scaleAmount } from "@/lib/servings";
import { stepParts } from "@/lib/step-parts";
import { strings } from "@/lib/strings";
import { StepTimer } from "./step-timer";

const t = strings.meals.cook;

type Ingredient = { name: string; amount: string | null; emoji: string | null };

/** What has been ticked off, kept on this device per day (or saved recipe) and dish. */
type Ticks = { steps: number[]; ingredients: string[] };

const NO_TICKS: Ticks = { steps: [], ingredients: [] };
const CHANGE_EVENT = "familien:cook-ticks";

function storageKey(place: string, dish: string) {
  return `familien:cook:${place}:${dish}`;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseTicks(raw: string | null): Ticks {
  if (!raw) return NO_TICKS;
  try {
    const value = JSON.parse(raw) as Partial<Ticks>;
    return {
      steps: Array.isArray(value.steps) ? value.steps.filter((step) => typeof step === "number") : [],
      ingredients: Array.isArray(value.ingredients)
        ? value.ingredients.filter((name) => typeof name === "string")
        : [],
    };
  } catch {
    return NO_TICKS;
  }
}

function writeTicks(key: string, ticks: Ticks | null) {
  try {
    if (ticks) window.localStorage.setItem(key, JSON.stringify(ticks));
    else window.localStorage.removeItem(key);
  } catch {
    // Private mode or full storage: the ticks just won't survive a reload.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Zoom (the extra large text) is one choice for all dishes, kept on this device. On until turned off. */
const ZOOM_KEY = "familien:cook-zoom";

function useZoom(): [boolean, () => void] {
  const zoom = useSyncExternalStore(
    subscribe,
    () => readRaw(ZOOM_KEY) !== "off",
    () => true,
  );
  function toggle() {
    try {
      window.localStorage.setItem(ZOOM_KEY, zoom ? "off" : "on");
    } catch {
      // Private mode or full storage: the choice can't be kept.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return [zoom, toggle];
}

/** Keeps the screen on while mounted, where the browser allows it; quiet where it doesn't. */
function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let active = true;

    async function request() {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (active) lock = next;
        else void next.release();
      } catch {
        // Refused (battery saver, no permission): the screen just sleeps as usual.
      }
    }

    // The browser drops the lock when the page is hidden; take it again on return.
    function onVisibility() {
      if (document.visibilityState === "visible") void request();
    }

    void request();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      if (lock && !lock.released) void lock.release().catch(() => {});
      lock = null;
    };
  }, []);
}

/**
 * Cooking mode for a day in the meal plan (`date`) or a saved recipe (`recipeId`): the dish,
 * its ingredients and its steps. "Afslut" goes back to `backHref`.
 */
export function CookingMode({
  date,
  recipeId,
  backHref,
  dish,
  ingredients: savedIngredients,
  recipe: savedRecipe,
}: {
  date?: string;
  recipeId?: string;
  backHref: string;
  dish: string;
  ingredients: Ingredient[];
  recipe: MealRecipe | null;
}) {
  useWakeLock();
  const [zoom, toggleZoom] = useZoom();

  // A change by voice shows at once; it goes back if saving it fails, and new data from the
  // server (after saving) replaces it.
  const [pending, setPending] = useState<RecipeDraft | null>(null);
  const [shownFor, setShownFor] = useState({ savedIngredients, savedRecipe });
  if (shownFor.savedIngredients !== savedIngredients || shownFor.savedRecipe !== savedRecipe) {
    setShownFor({ savedIngredients, savedRecipe });
    setPending(null);
  }
  const ingredients: Ingredient[] = pending ? pending.ingredients : savedIngredients;
  const recipe: MealRecipe | null = pending
    ? {
        url: savedRecipe?.url ?? "",
        title: savedRecipe?.title ?? dish,
        steps: pending.steps,
        servings: servingsText(pending.servings),
      }
    : savedRecipe;

  const key = storageKey(date ?? `recipe:${recipeId}`, dish);
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );
  const ticks = useMemo(() => parseTicks(raw), [raw]);
  const doneSteps = new Set(ticks.steps);
  const doneIngredients = new Set(ticks.ingredients);

  const steps = recipe?.steps ?? [];
  const nextStep = steps.findIndex((_, index) => !doneSteps.has(index));
  const nextIngredient = ingredients.findIndex((item) => !doneIngredients.has(item.name));
  const anyTicked = ticks.steps.length > 0 || ticks.ingredients.length > 0;

  const baseServings = parseServings(recipe?.servings);
  const [servings, setServings] = useServings(dish, baseServings);
  const factor = baseServings && servings ? servings / baseServings : 1;

  // Opened again on a dish already under way: straight to the step that is next, once. From a
  // timer's message (#cook-step-3), to that timer's step instead.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || raw === null) return;
    resumed.current = true;
    if (goToHashStep()) return;
    if (ticks.steps.length === 0 || nextStep === -1) return;
    const item = document.getElementById(`cook-step-${nextStep}`);
    item?.scrollIntoView({ block: "center" });
    item?.querySelector("button")?.focus({ preventScroll: true });
  }, [raw, ticks.steps.length, nextStep]);

  // A tap on a timer's message while the page is open changes only the #step.
  useEffect(() => {
    const onHash = () => goToHashStep();
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  // Each tap starts from what is saved, so quick taps don't undo each other.
  function toggleStep(index: number) {
    const saved = parseTicks(readRaw(key));
    const next = saved.steps.includes(index)
      ? saved.steps.filter((step) => step !== index)
      : [...saved.steps, index];
    writeTicks(key, { ...saved, steps: next });
    // Ticked off: always bring the next step to the middle of the screen, with focus on it.
    if (!saved.steps.includes(index)) {
      const upcoming = steps.findIndex((_, step) => !next.includes(step));
      if (upcoming !== -1) bringUp(`cook-step-${upcoming}`);
    }
  }

  // Like the steps: ticked off, the next ingredient comes to the middle, with focus on it.
  // The last one ticked off: on to the step that is next.
  function toggleIngredient(name: string) {
    const saved = parseTicks(readRaw(key));
    const next = saved.ingredients.includes(name)
      ? saved.ingredients.filter((entry) => entry !== name)
      : [...saved.ingredients, name];
    writeTicks(key, { ...saved, ingredients: next });
    if (saved.ingredients.includes(name)) return;
    const upcoming = ingredients.findIndex((item) => !next.includes(item.name));
    if (upcoming !== -1) return bringUp(`cook-ingredient-${upcoming}`);
    const step = steps.findIndex((_, index) => !saved.steps.includes(index));
    if (step !== -1) bringUp(`cook-step-${step}`);
  }

  /** An ingredient or step to the middle of the screen, with focus on its button. */
  function bringUp(id: string) {
    requestAnimationFrame(() => {
      const item = document.getElementById(id);
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      item?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      (item?.tagName === "BUTTON" ? item : item?.querySelector("button"))?.focus({ preventScroll: true });
    });
  }

  function restart() {
    if (window.confirm(t.confirmRestart)) writeTicks(key, null);
  }

  const weekday = date ? formatWeekday(date) : "";
  const hasContent = dish && (ingredients.length > 0 || recipe);

  return (
    // Over everything, menus included: only the cooking is on screen.
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-night text-stone-900">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-night/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        {/* Afslut and Start forfra on the left, zoom and the microphone (change the recipe by voice while cooking) on the right. */}
        <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-3 px-4 py-3">
          <Link
            href={backHref}
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-lilac px-4 text-lg font-semibold text-night"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[2.2]">
              <path d="M12.5 4.5L7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {t.exit}
          </Link>
          {anyTicked && (
            <button
              type="button"
              onClick={restart}
              className="min-h-12 rounded-xl px-3 text-base font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
            >
              {t.restart}
            </button>
          )}
          <span className="flex-1" />
          {hasContent && (
            <button
              type="button"
              onClick={toggleZoom}
              aria-pressed={zoom}
              aria-label={t.zoom}
              title={t.zoom}
              className={`flex size-12 shrink-0 items-center justify-center rounded-full ring-1 ${
                zoom ? "bg-lilac text-night ring-lilac" : "text-stone-700 ring-stone-300 hover:bg-stone-100"
              }`}
            >
              <ZoomIcon on={zoom} />
            </button>
          )}
          {hasContent && (
            <RecipeVoice
              large
              onSaving={setPending}
              target={date ? { cookDay: date } : { cookRecipe: recipeId! }}
              draft={{
                dish,
                description: "",
                cookingTime: "normal",
                servings: baseServings,
                ingredients,
                steps,
              }}
            />
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-6 pb-[calc(4rem+env(safe-area-inset-bottom))]">
        {!hasContent ? (
          <p className="text-xl leading-relaxed text-stone-600">{t.nothing}</p>
        ) : (
          <>
            {weekday && <p className="mb-1 text-sm text-stone-500 first-letter:uppercase">{weekday}</p>}
            <h1 className={`font-display leading-tight font-bold tracking-tight text-balance ${zoom ? "text-4xl" : "text-2xl"}`}>{dish}</h1>
            {baseServings && servings ? (
              <div className="mt-4">
                <ServingsStepper count={servings} base={baseServings} onChange={setServings} large={zoom} />
              </div>
            ) : (
              recipe?.servings && <p className={`mt-2 text-stone-500 ${zoom ? "text-lg" : "text-base"}`}>{recipe.servings}</p>
            )}

            {ingredients.length > 0 && (
              <section aria-labelledby="cook-ingredients" className="mt-8">
                <h2 id="cook-ingredients" className={`mb-3 font-semibold ${zoom ? "text-2xl" : "text-lg"}`}>
                  {t.ingredients}
                </h2>
                <ul className="divide-y divide-stone-200">
                  {ingredients.map((item, index) => {
                    const done = doneIngredients.has(item.name);
                    // The first not ticked off is marked, like the step that is next.
                    const current = index === nextIngredient;
                    const name = item.name.charAt(0).toLocaleUpperCase("da-DK") + item.name.slice(1);
                    return (
                      <li key={item.name}>
                        <button
                          type="button"
                          id={`cook-ingredient-${index}`}
                          role="checkbox"
                          aria-checked={done}
                          aria-current={current ? "step" : undefined}
                          onClick={() => toggleIngredient(item.name)}
                          className={`flex w-full items-center rounded-2xl text-left leading-snug transition ${
                            zoom ? "min-h-16 gap-4 py-3 text-2xl" : "min-h-12 gap-3 py-2 text-base"
                          } ${
                            done ? "opacity-45" : current ? "-mx-3 w-[calc(100%+1.5rem)] bg-white px-3 ring-2 ring-lilac" : ""
                          }`}
                        >
                          <Tick done={done} large={zoom} />
                          <span aria-hidden className={`shrink-0 text-center leading-none ${zoom ? "w-8 text-2xl" : "w-6 text-lg"}`}>
                            {item.emoji}
                          </span>
                          <span className="min-w-0 flex-1">
                            {name}
                          </span>
                          {item.amount && (
                            <span className={`shrink-0 font-medium text-stone-600 tabular-nums ${zoom ? "text-xl" : "text-base"}`}>
                              {scaleAmount(item.amount, factor)}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {recipe && (
              <section aria-labelledby="cook-steps" className="mt-10">
                <h2 id="cook-steps" className={`mb-4 font-semibold ${zoom ? "text-2xl" : "text-lg"}`}>
                  {t.steps}
                </h2>
                {steps.length > 0 ? (
                  <ol className={zoom ? "space-y-5" : "space-y-3"}>
                    {steps.map((step, index) => {
                      const done = doneSteps.has(index);
                      const current = index === nextStep;
                      return (
                        <li
                          key={index}
                          id={`cook-step-${index}`}
                          className={`flex flex-col rounded-2xl transition ${
                            current ? "bg-white ring-2 ring-lilac" : done ? "" : "ring-1 ring-stone-200"
                          }`}
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={done}
                            aria-current={current ? "step" : undefined}
                            onClick={() => toggleStep(index)}
                            className={`flex min-w-0 rounded-2xl text-left transition ${zoom ? "gap-4 p-4" : "gap-3 p-3"} ${done ? "opacity-40" : ""}`}
                          >
                            <span
                              aria-hidden
                              className={`flex shrink-0 items-center justify-center rounded-full font-bold ${zoom ? "size-11 text-xl" : "size-8 text-base"} ${
                                done
                                  ? "bg-mint text-night"
                                  : current
                                    ? "bg-lilac text-night"
                                    : "bg-stone-100 text-stone-600"
                              }`}
                            >
                              {done ? <CheckIcon /> : index + 1}
                            </span>
                            <span className="sr-only">{t.stepLabel(index + 1)}: </span>
                            <span
                              className={`min-w-0 flex-1 pt-1 ${zoom ? "text-[1.6rem] leading-[1.55]" : "text-base leading-normal"}`}
                            >
                              <StepText step={step} />
                            </span>
                          </button>
                          {/* Outside the step's button, below it: a timer for each time the step names. It
                              stays when the step is ticked off, so a running timer goes on. */}
                          <StepTimers step={step} index={index} dish={dish} zoom={zoom} />
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="text-xl leading-relaxed text-stone-600">{t.noSteps}</p>
                )}
                {steps.length > 0 && nextStep === -1 && (
                  <p role="status" className={`mt-6 font-semibold text-mint ${zoom ? "text-2xl" : "text-lg"}`}>
                    {t.done}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/** The step with its oven temperatures and times picked out. */
function StepText({ step }: { step: string }) {
  return stepParts(step).map((part, index) => {
    if (part.kind === "temperature") {
      const degrees = part.to ? `${part.from}–${part.to}` : String(part.from);
      return (
        <span
          key={index}
          className="inline-flex items-baseline gap-0.5 font-semibold whitespace-nowrap text-amber-900"
        >
          <ThermometerIcon />
          {degrees}
          <span className="text-[0.75em]">°C</span>
        </span>
      );
    }
    if (part.kind === "time") {
      return (
        <span key={index} className="font-semibold whitespace-nowrap text-stone-950 underline decoration-lilac decoration-2 underline-offset-4">
          {part.text}
        </span>
      );
    }
    return <span key={index}>{part.text}</span>;
  });
}

/** Brings the step named in the address (#cook-step-3) to the middle, with focus. False when none is. */
function goToHashStep(): boolean {
  const match = /^#cook-step-(\d+)$/.exec(location.hash);
  const item = match && document.getElementById(`cook-step-${match[1]}`);
  if (!item) return false;
  item.scrollIntoView({ block: "center" });
  item.querySelector("button")?.focus({ preventScroll: true });
  return true;
}

function StepTimers({
  step,
  index: stepIndex,
  dish,
  zoom,
}: {
  step: string;
  index: number;
  dish: string;
  zoom: boolean;
}) {
  const times = stepParts(step).filter((part) => part.kind === "time");
  if (times.length === 0) return null;
  return (
    // In the step's card, under its text (in line with it).
    <div className={`-mt-1 flex flex-wrap gap-3 pr-4 pb-4 ${zoom ? "pl-[4.75rem]" : "pl-14"}`}>
      {times.map((part, index) => (
        <StepTimer key={index} seconds={part.seconds} label={part.text} dish={dish} step={stepIndex} />
      ))}
    </div>
  );
}

function ThermometerIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[0.8em] self-center fill-none stroke-current stroke-2 [stroke-linecap:round]">
      <path d="M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0z" />
    </svg>
  );
}

/** A magnifying glass: with a minus while zoom is on (a tap makes it smaller), a plus while it is off. */
function ZoomIcon({ on }: { on: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round]">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d={`M15.5 15.5L20.5 20.5M7.5 10.5h6${on ? "" : "M10.5 7.5v6"}`} />
    </svg>
  );
}

function Tick({ done, large }: { done: boolean; large: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full ring-2 ${large ? "size-9" : "size-7"} ${
        done ? "bg-mint text-night ring-mint" : "ring-stone-300"
      }`}
    >
      {done && <CheckIcon />}
    </span>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-6 fill-none stroke-current stroke-[2.5]">
      <path d="M5 10.5l3.5 3.5L15 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

