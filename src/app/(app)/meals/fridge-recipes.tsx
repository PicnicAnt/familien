"use client";

import { useState } from "react";
import { cancelAiWork } from "@/lib/ai-cancel";
import type { MealDayDto } from "@/lib/meal-types";
import type { FridgeRecipeOption } from "@/lib/recipe-finder";
import { strings } from "@/lib/strings";
import { chooseWebRecipe, findFridgeRecipes } from "./actions";

const t = strings.meals;

type State =
  | { step: "idle" }
  | { step: "searching"; token: string }
  | { step: "failed" }
  | { step: "options"; fresh: string[]; options: FridgeRecipeOption[]; choosing: string | null; token: string | null; failed: boolean };

/**
 * "Tøm køleskabet" on a day of the meal plan: recipes from the web that use the fresh things on
 * Inventar, each with all its ingredients marked by whether the family has them. The one chosen
 * is written for the family and put on the day (as "Find opskrift på nettet" does).
 * Returns the button (for the day's row of buttons) and the choices (for under it).
 */
export function useFridgeRecipes(date: string, onChosen: (days: MealDayDto[]) => void) {
  const [state, setState] = useState<State>({ step: "idle" });
  const busy = state.step === "searching";

  async function search() {
    const token = crypto.randomUUID();
    setState({ step: "searching", token });
    const result = await findFridgeRecipes(date, token).catch(() => ({ ok: false }) as const);
    setState((current) =>
      current.step === "searching" && current.token === token
        ? result.ok
          ? { step: "options", fresh: result.fresh, options: result.options, choosing: null, token: null, failed: false }
          : { step: "failed" }
        : current,
    );
  }

  async function choose(option: FridgeRecipeOption) {
    if (state.step !== "options" || state.choosing) return;
    const token = crypto.randomUUID();
    setState({ ...state, choosing: option.url, token, failed: false });
    const result = await chooseWebRecipe(date, option.title, option.url, token).catch(() => ({ ok: false }) as const);
    if (result.ok) {
      onChosen(result.days);
      setState({ step: "idle" });
      return;
    }
    setState((current) =>
      current.step === "options" && current.token === token ? { ...current, choosing: null, token: null, failed: true } : current,
    );
  }

  function stop() {
    if (state.step === "searching") void cancelAiWork(state.token);
    if (state.step === "options" && state.token) void cancelAiWork(state.token);
    setState({ step: "idle" });
  }

  function button(disabled: boolean) {
    return (
      <button
        type="button"
        onClick={busy ? stop : () => void search()}
        disabled={disabled && !busy}
        aria-label={busy ? `${t.emptyFridgeSearching} ${strings.ai.stopHint}` : t.emptyFridgeAbout}
        title={t.emptyFridgeAbout}
        className={`relative flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-50 ${
          busy ? "ai-busy" : ""
        }`}
      >
        <FridgeIcon />
        {t.emptyFridge}
      </button>
    );
  }

  const close = (
    <button type="button" onClick={stop} className="min-h-8 shrink-0 rounded-lg px-2 text-sm text-stone-600 hover:bg-stone-100">
      {strings.recipes.webClose}
    </button>
  );

  const choices =
    state.step === "idle" ? null : state.step === "searching" ? (
      <p className="text-sm text-stone-500" role="status">
        {t.emptyFridgeSearching}
      </p>
    ) : state.step === "failed" ? (
      <div className="flex items-start justify-between gap-2">
        <p role="alert" className="text-sm text-red-600">
          {t.emptyFridgeFailed}
        </p>
        {close}
      </div>
    ) : (
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-stone-200">
        <div className="flex items-start justify-between gap-2 px-1">
          <div>
            <p className="font-semibold text-stone-900">{t.emptyFridge}</p>
            {state.fresh.length > 0 && <p className="text-xs text-stone-500">{t.emptyFridgeFresh(state.fresh.join(", "))}</p>}
          </div>
          {close}
        </div>
        {state.fresh.length === 0 ? (
          <p className="px-1 pb-1 text-sm text-stone-600">{t.emptyFridgeNoFresh}</p>
        ) : state.options.length === 0 ? (
          <p className="px-1 pb-1 text-sm text-stone-600">{t.emptyFridgeNone}</p>
        ) : (
          <>
            <p className="px-1 text-xs text-stone-500">{t.emptyFridgeHint}</p>
            <ol className="divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-300">
              {state.options.map((option, index) => {
                const choosing = state.choosing === option.url;
                return (
                  <li key={option.url} className="flex items-start gap-1 pr-1">
                    <button
                      type="button"
                      onClick={() => void choose(option)}
                      disabled={!!state.choosing}
                      className={`flex flex-1 items-start gap-3 px-3 py-2.5 text-left hover:bg-stone-100 disabled:cursor-default disabled:hover:bg-transparent ${
                        state.choosing && !choosing ? "opacity-50" : ""
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-lilac/15 text-xs font-semibold text-lilac ${
                          choosing ? "ai-busy" : ""
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-stone-900">{option.title}</span>
                        <span className={`block text-sm leading-snug text-stone-500 ${choosing ? "animate-pulse" : ""}`}>
                          {choosing
                            ? t.emptyFridgeChoosing
                            : [option.site, option.servings, t.emptyFridgeHave(option.haveCount, option.ingredientCount)].filter(Boolean).join(" · ")}
                        </span>
                        {/* All the recipe's ingredients: what is on Inventar has a tick; the fresh ones are bold. */}
                        <span className="mt-1.5 flex flex-wrap gap-1">
                          {option.ingredients.map((item, position) => (
                            <span
                              key={position}
                              className={`rounded-full px-2 py-0.5 text-xs ${
                                item.have ? "bg-lilac/15 text-lilac" : "bg-stone-100 text-stone-500"
                              } ${item.fresh ? "font-semibold" : ""}`}
                            >
                              {item.have && <span aria-hidden>✓ </span>}
                              {item.name}
                              <span className="sr-only">, {item.have ? t.emptyFridgeHaveIt : t.emptyFridgeMissing}</span>
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                    <a
                      href={option.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${option.title} ${t.opensInNewTab}`}
                      className="mt-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                    >
                      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4h5v5M16 4l-7 7M14 12v3.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5v-9a.5.5 0 0 1 .5-.5H8" />
                      </svg>
                    </a>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        {state.failed && <p className="px-1 text-sm text-red-600">{t.emptyFridgeChooseFailed}</p>}
      </div>
    );

  return { button, choices, busy };
}

/** A fridge, the AI way (sparkles go round it while busy). */
function FridgeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-4 fill-none stroke-current stroke-[1.6]" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="2.5" width="10" height="15" rx="1.5" />
      <path d="M5 8h10M8 4.5v2M8 10v3" />
    </svg>
  );
}
