"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelAiWork } from "@/lib/ai-cancel";
import type { WebRecipeOption } from "@/lib/recipe-finder";
import { strings } from "@/lib/strings";
import { chooseWebRecipe, findWebRecipeOptions } from "../meals/actions";

const t = strings.recipes;

type State =
  | { step: "idle" }
  | { step: "searching"; token: string; dish: string }
  | { step: "options"; dish: string; options: WebRecipeOption[]; choosing: string | null; token: string | null; failed: boolean };

/**
 * "Find opskrift på nettet" for a day on the meal plan: Claude searches the web for what is
 * written in the search field (or the day's dish) and offers 5 recipes, best first. The one
 * chosen is written for the family and put on the day; then back to the meal plan.
 * Returns the button (for inside the search field) and the choices (for under it).
 */
export function useWebRecipes(date: string) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "idle" });

  async function search(dish: string) {
    const token = crypto.randomUUID();
    setState({ step: "searching", token, dish });
    const result = await findWebRecipeOptions(date, dish, token).catch(() => ({ ok: false }) as const);
    setState((current) =>
      current.step === "searching" && current.token === token
        ? { step: "options", dish, options: result.ok ? result.options : [], choosing: null, token: null, failed: false }
        : current,
    );
  }

  async function choose(option: WebRecipeOption) {
    if (state.step !== "options" || state.choosing) return;
    const token = crypto.randomUUID();
    const dish = state.dish;
    setState({ ...state, choosing: option.url, token, failed: false });
    const result = await chooseWebRecipe(date, dish, option.url, token).catch(() => ({ ok: false }) as const);
    if (result.ok) {
      router.push("/meals");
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

  function button(text: string) {
    const dish = text.trim();
    const busy = state.step === "searching";
    return (
      <button
        type="button"
        onClick={busy ? stop : () => void search(dish)}
        disabled={!busy && !dish}
        aria-label={busy ? `${t.webSearching} ${strings.ai.stopHint}` : t.findOnWebFor(dish)}
        title={t.findOnWeb}
        className={`relative flex size-9 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 disabled:opacity-40 ${busy ? "ai-busy" : ""}`}
      >
        {/* A globe: the web. */}
        <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-5 fill-none stroke-current stroke-[1.6]" strokeLinecap="round">
          <circle cx="10" cy="10" r="7" />
          <path d="M3 10h14M10 3c-2.2 2-3 4.4-3 7s.8 5 3 7c2.2-2 3-4.4 3-7s-.8-5-3-7Z" strokeLinejoin="round" />
        </svg>
      </button>
    );
  }

  const choices =
    state.step === "idle" ? null : state.step === "searching" ? (
      <p className="px-1 text-sm text-stone-500" role="status">
        {t.webSearching}
      </p>
    ) : (
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-lilac/50">
        <div className="flex items-start justify-between gap-2 px-1">
          <div>
            <p className="font-semibold text-stone-900">{t.webTitle(state.dish)}</p>
            {state.options.length > 0 && <p className="text-xs text-stone-500">{t.webHint}</p>}
          </div>
          <button type="button" onClick={stop} className="min-h-8 shrink-0 rounded-lg px-2 text-sm text-stone-600 hover:bg-stone-100">
            {t.webClose}
          </button>
        </div>
        {state.options.length === 0 ? (
          <p className="px-1 pb-1 text-sm text-stone-600">
            {t.webNone}{" "}
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(`opskrift ${state.dish}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-stone-300 underline-offset-2"
            >
              {strings.meals.searchYourself}
            </a>
          </p>
        ) : (
          <ol className="divide-y divide-stone-200">
            {state.options.map((option, index) => {
              const busy = state.choosing === option.url;
              return (
                <li key={option.url} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void choose(option)}
                    disabled={!!state.choosing}
                    className={`relative flex min-h-12 flex-1 items-start gap-2.5 rounded-lg px-1 py-2 text-left hover:bg-stone-100 disabled:cursor-default ${busy ? "ai-busy" : state.choosing ? "opacity-50" : ""}`}
                  >
                    <span className="w-4 shrink-0 pt-px text-sm font-semibold text-lilac tabular-nums">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-stone-900">{option.title}</span>
                      <span className="block text-xs text-stone-500">
                        {busy
                          ? t.webChoosing
                          : [option.site, option.servings, t.ingredientCount(option.ingredientCount)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                  <a
                    href={option.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${option.title} ${strings.meals.opensInNewTab}`}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                  >
                    <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4h5v5M16 4l-7 7M14 12v3.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5v-9a.5.5 0 0 1 .5-.5H8" />
                    </svg>
                  </a>
                </li>
              );
            })}
          </ol>
        )}
        {state.failed && <p className="px-1 text-sm text-red-600">{t.webFailed}</p>}
      </div>
    );

  return { button, choices };
}
