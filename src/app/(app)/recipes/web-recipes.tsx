"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { cancelAiWork } from "@/lib/ai-cancel";
import type { WebRecipeOption } from "@/lib/recipe-finder";
import { strings } from "@/lib/strings";
import { chooseWebRecipe, findWebRecipeOptions } from "../meals/actions";
import { addRecipeFromWeb, findRecipesOnWeb } from "./actions";

/** A whole link in the search field: "Tilføj fra link" instead of a search. */
export const isLink = (text: string) => /^https?:\/\/\S+\.\S+$/i.test(text.trim());

const t = strings.recipes;

type State =
  | { step: "idle" }
  | { step: "searching"; token: string; dish: string }
  | { step: "importing"; token: string; url: string; failed: boolean }
  | { step: "options"; dish: string; options: WebRecipeOption[]; choosing: string | null; token: string | null; failed: boolean };

/**
 * "Find opskrift på nettet": Claude searches the web for what is written in the search field
 * (or the day's dish) and offers 5 recipes, best first. The one chosen is written for the family:
 * - for a day on the meal plan (`date`): put on the day; then back to the meal plan.
 * - on Opskrifter (no date): saved as a recipe, which then opens. A link written in the field
 *   is saved the same way, without a search ("Tilføj fra link").
 * Returns the button (for inside the search field) and the choices (for under it).
 */
export function useWebRecipes(date: string | null) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "idle" });

  /**
   * To the page that was chosen. Back to idle in the same transition: "Læser…" stays until the
   * page shows, and is gone when going back (the page is kept as it was).
   */
  function go(href: string) {
    startTransition(() => {
      router.push(href);
      setState({ step: "idle" });
    });
  }

  async function search(dish: string) {
    const token = crypto.randomUUID();
    setState({ step: "searching", token, dish });
    const result = await (date ? findWebRecipeOptions(date, dish, token) : findRecipesOnWeb(dish, token)).catch(
      () => ({ ok: false }) as const,
    );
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
    if (!date) {
      const saved = await addRecipeFromWeb(option.url, token).catch(() => ({ error: true }) as const);
      if ("id" in saved) return go(`/recipes/${saved.id}`);
    } else {
      const result = await chooseWebRecipe(date, dish, option.url, token).catch(() => ({ ok: false }) as const);
      if (result.ok) {
        go("/meals");
        return;
      }
    }
    setState((current) =>
      current.step === "options" && current.token === token ? { ...current, choosing: null, token: null, failed: true } : current,
    );
  }

  /** "Tilføj fra link": the page's recipe saved under Opskrifter, then opened. */
  async function importLink(url: string) {
    const token = crypto.randomUUID();
    setState({ step: "importing", token, url, failed: false });
    const saved = await addRecipeFromWeb(url, token).catch(() => ({ error: true }) as const);
    if ("id" in saved) return go(`/recipes/${saved.id}`);
    setState((current) => (current.step === "importing" && current.token === token ? { ...current, failed: true } : current));
  }

  /** What the button does for this text: a link is saved, anything else is searched for. */
  function run(text: string) {
    const value = text.trim();
    if (!date && isLink(value)) void importLink(value);
    else if (value) void search(value);
  }

  function stop() {
    if (state.step === "searching" || (state.step === "importing" && !state.failed)) void cancelAiWork(state.token);
    if (state.step === "options" && state.token) void cancelAiWork(state.token);
    setState({ step: "idle" });
  }

  function button(text: string) {
    const dish = text.trim();
    const link = !date && isLink(dish);
    const busy = state.step === "searching" || (state.step === "importing" && !state.failed);
    return (
      <button
        type="button"
        onClick={busy ? stop : () => run(dish)}
        disabled={!busy && !dish}
        aria-label={
          busy
            ? `${state.step === "importing" ? t.linkReading : t.webSearching} ${strings.ai.stopHint}`
            : link
              ? t.addFromLink
              : t.findOnWebFor(dish)
        }
        title={link ? t.addFromLink : t.findOnWeb}
        className={`relative flex size-9 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 disabled:opacity-40 ${busy ? "ai-busy" : ""}`}
      >
        {link || state.step === "importing" ? (
          // A link: the page's recipe is saved.
          <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-5 fill-none stroke-current stroke-[1.6]" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5" />
            <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
          </svg>
        ) : (
          // A globe: the web.
          <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-5 fill-none stroke-current stroke-[1.6]" strokeLinecap="round">
            <circle cx="10" cy="10" r="7" />
            <path d="M3 10h14M10 3c-2.2 2-3 4.4-3 7s.8 5 3 7c2.2-2 3-4.4 3-7s-.8-5-3-7Z" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    );
  }

  const choices =
    state.step === "idle" ? null : state.step === "searching" ? (
      <p className="px-1 text-sm text-stone-500" role="status">
        {t.webSearching}
      </p>
    ) : state.step === "importing" ? (
      <p className={`px-1 text-sm ${state.failed ? "text-red-600" : "text-stone-500"}`} role={state.failed ? "alert" : "status"}>
        {state.failed ? t.linkFailed : t.linkReading}
      </p>
    ) : (
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-stone-200">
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
          // Like the meal plan's 5 dishes: a numbered list in a frame, the number in a lilac circle.
          <ol className="divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-300">
            {state.options.map((option, index) => {
              const busy = state.choosing === option.url;
              return (
                <li key={option.url} className="flex items-center gap-1 pr-1">
                  <button
                    type="button"
                    onClick={() => void choose(option)}
                    disabled={!!state.choosing}
                    className={`flex flex-1 items-start gap-3 px-3 py-2.5 text-left hover:bg-stone-100 disabled:cursor-default disabled:hover:bg-transparent ${state.choosing && !busy ? "opacity-50" : ""}`}
                  >
                    {/* While this one is read, the rainbow goes round its number. */}
                    <span
                      aria-hidden
                      className={`relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-lilac/15 text-xs font-semibold text-lilac ${busy ? "ai-busy" : ""}`}
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-stone-900">{option.title}</span>
                      <span className={`block text-sm leading-snug text-stone-500 ${busy ? "animate-pulse" : ""}`}>
                        {busy
                          ? date
                            ? t.webChoosing
                            : t.linkReading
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

  return { button, choices, run };
}
