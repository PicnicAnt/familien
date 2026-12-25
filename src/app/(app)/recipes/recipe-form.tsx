"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { RecipeDraft } from "@/lib/recipe-draft";
import { strings } from "@/lib/strings";
import { reviseRecipeByVoice, saveRecipe } from "./actions";
import { VoiceButton } from "./voice-button";
import { Select } from "@/components/select";
import { COOKING_TIME_ICON } from "@/lib/meal-types";
import { ListIcon } from "@/components/list-icons";

const t = strings.recipes.form;
const TIMES = ["quick", "normal", "long"] as const;

// Fresh keys for rows, so typing in and removing rows don't mix them up.
let rows = 0;
const newKey = () => `row-${rows++}`;

const input =
  "rounded-lg bg-transparent px-3 py-2.5 text-stone-900 ring-1 ring-stone-300 outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-lilac";

type Props = { id: string | null; initial: RecipeDraft };

/**
 * Create or edit a recipe; "Ret med tale" changes it from a spoken message before it is saved.
 * Next.js keeps a page's state when it is left, so the form starts over each time it is opened
 * (a new bfcacheId); going back in the browser still finds what was typed.
 */
export function RecipeForm(props: Props) {
  const { bfcacheId } = useRouter();
  return <Form key={bfcacheId} {...props} />;
}

function Form({ id, initial }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState("");
  const [revising, setRevising] = useState(false);
  const [summary, setSummary] = useState("");
  // The recipe before Claude's changes, for "Annuller".
  const [before, setBefore] = useState<RecipeDraft | null>(null);
  const [ingredientKeys, setIngredientKeys] = useState(() => initial.ingredients.map(newKey));
  const [stepKeys, setStepKeys] = useState(() => initial.steps.map(newKey));

  function patch(values: Partial<RecipeDraft>) {
    setDraft((current) => ({ ...current, ...values }));
  }

  function setIngredient(index: number, values: Partial<RecipeDraft["ingredients"][number]>) {
    patch({ ingredients: draft.ingredients.map((item, at) => (at === index ? { ...item, ...values } : item)) });
  }

  function addIngredient() {
    patch({ ingredients: [...draft.ingredients, { name: "", amount: null, emoji: null }] });
    setIngredientKeys((keys) => [...keys, newKey()]);
  }

  function removeIngredient(index: number) {
    patch({ ingredients: draft.ingredients.filter((_, at) => at !== index) });
    setIngredientKeys((keys) => keys.filter((_, at) => at !== index));
  }

  function setStep(index: number, text: string) {
    patch({ steps: draft.steps.map((step, at) => (at === index ? text : step)) });
  }

  function addStep() {
    patch({ steps: [...draft.steps, ""] });
    setStepKeys((keys) => [...keys, newKey()]);
  }

  function removeStep(index: number) {
    patch({ steps: draft.steps.filter((_, at) => at !== index) });
    setStepKeys((keys) => keys.filter((_, at) => at !== index));
  }

  async function revise(instruction: string) {
    setRevising(true);
    setSummary("");
    setError("");
    const result = await reviseRecipeByVoice(clean(draft), instruction).catch(() => ({ error: true }) as const);
    setRevising(false);
    if ("error" in result) {
      setError(t.voiceFailed);
      return;
    }
    setBefore((current) => current ?? draft);
    show(result.draft);
    setSummary(result.summary);
  }

  function show(next: RecipeDraft) {
    setDraft(next);
    setIngredientKeys(next.ingredients.map(newKey));
    setStepKeys(next.steps.map(newKey));
  }

  /** Back to the recipe as it was before "Ret med tale". */
  function discard() {
    if (before) show(before);
    setBefore(null);
    setSummary("");
  }

  function save() {
    if (!draft.dish.trim()) {
      setError(t.dishMissing);
      return;
    }
    setError("");
    startSaving(async () => {
      // No connection: a message, and what was typed stays.
      const result = await saveRecipe(id, clean(draft)).catch(() => ({ error: true }) as const);
      if ("error" in result) setError(t.saveFailed);
      // A new recipe takes the form's place, so going back doesn't lead to saving it once more.
      else if (id) router.push(`/recipes/${result.id}`);
      else router.replace(`/recipes/${result.id}`);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="space-y-6"
    >
      <VoiceButton busy={revising} onMessage={revise} />
      {summary && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-mint/15 px-3.5 py-2.5 text-sm text-stone-800 ring-1 ring-mint/50"
        >
          <span className="basis-full">
            {summary} {t.checkAndSave}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="min-h-10 rounded-lg bg-lilac px-4 font-semibold text-night hover:bg-lilac/90 disabled:opacity-50"
          >
            {saving ? t.saving : t.save}
          </button>
          <button
            type="button"
            onClick={discard}
            className="min-h-10 rounded-lg px-3 font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
          >
            {t.discard}
          </button>
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-stone-700">{t.dish}</span>
        <input
          value={draft.dish}
          onChange={(event) => patch({ dish: event.target.value })}
          required
          maxLength={200}
          placeholder={t.dishPlaceholder}
          className={`${input} w-full text-lg font-semibold`}
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-stone-700">{t.description}</span>
        <textarea
          value={draft.description}
          onChange={(event) => patch({ description: event.target.value })}
          rows={2}
          maxLength={1000}
          className={`${input} w-full`}
        />
      </label>

      <div className="flex flex-wrap gap-4">
        <label className="space-y-1.5">
          <span className="block text-sm font-medium text-stone-700">{t.servings}</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={draft.servings ?? ""}
            onChange={(event) => {
              const value = Number(event.target.value);
              patch({ servings: event.target.value && value > 0 ? Math.round(value) : null });
            }}
            className={`${input} w-28`}
          />
        </label>
        <div className="space-y-1.5">
          <span id="recipe-time-label" className="block text-sm font-medium text-stone-700">{strings.meals.cookingTime}</span>
          <Select<RecipeDraft["cookingTime"]>
            value={draft.cookingTime}
            onChange={(cookingTime) => patch({ cookingTime })}
            aria-labelledby="recipe-time-label"
            options={TIMES.map((time) => ({
              value: time,
              label: strings.meals.cookingTimes[time],
              icon: <ListIcon icon={COOKING_TIME_ICON[time]} size={18} />,
            }))}
            className={`${input} w-auto`}
          />
        </div>
      </div>

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 font-semibold">{strings.recipes.ingredients}</legend>
        <ul className="space-y-2">
          {draft.ingredients.map((item, index) => (
            <li key={ingredientKeys[index]} className="flex items-center gap-2">
              <input
                value={item.amount ?? ""}
                onChange={(event) => setIngredient(index, { amount: event.target.value || null })}
                aria-label={t.amountFor(item.name || t.ingredientNumber(index + 1))}
                placeholder={t.amountPlaceholder}
                maxLength={60}
                className={`${input} w-24 min-w-0 shrink-0`}
              />
              <input
                value={item.name}
                onChange={(event) => setIngredient(index, { name: event.target.value, emoji: null })}
                aria-label={t.ingredientNumber(index + 1)}
                placeholder={t.ingredientPlaceholder}
                maxLength={120}
                className={`${input} min-w-0 flex-1`}
              />
              <RemoveButton label={t.removeIngredient(item.name || t.ingredientNumber(index + 1))} onClick={() => removeIngredient(index)} />
            </li>
          ))}
        </ul>
        <AddButton onClick={addIngredient}>{t.addIngredient}</AddButton>
      </fieldset>

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 font-semibold">{strings.recipes.steps}</legend>
        <ol className="space-y-2">
          {draft.steps.map((step, index) => (
            <li key={stepKeys[index]} className="flex items-start gap-2">
              <span className="mt-2.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-lilac/20 text-sm font-semibold text-lilac">
                {index + 1}
              </span>
              <textarea
                value={step}
                onChange={(event) => setStep(index, event.target.value)}
                aria-label={t.stepNumber(index + 1)}
                rows={3}
                maxLength={1000}
                className={`${input} min-w-0 flex-1`}
              />
              <RemoveButton label={t.removeStep(index + 1)} onClick={() => removeStep(index)} />
            </li>
          ))}
        </ol>
        <AddButton onClick={addStep}>{t.addStep}</AddButton>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-4">
        <button
          type="submit"
          disabled={saving || revising}
          className="min-h-12 rounded-xl bg-lilac px-6 font-semibold text-night hover:bg-lilac/90 disabled:opacity-50"
        >
          {saving ? t.saving : t.save}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="min-h-12 rounded-xl px-4 font-medium text-stone-600 hover:bg-stone-100"
        >
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** Empty rows left out, before saving or asking Claude. */
function clean(draft: RecipeDraft): RecipeDraft {
  return {
    ...draft,
    dish: draft.dish.trim(),
    ingredients: draft.ingredients.filter((item) => item.name.trim()),
    steps: draft.steps.filter((step) => step.trim()),
  };
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-red-700"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.8]">
        <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" strokeLinecap="round" />
      </svg>
    </button>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
        <path d="M10 4.5v11M4.5 10h11" strokeLinecap="round" />
      </svg>
      {children}
    </button>
  );
}
