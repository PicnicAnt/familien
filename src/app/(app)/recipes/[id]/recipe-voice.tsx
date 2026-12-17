"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RecipeDraft } from "@/lib/recipe-draft";
import { strings } from "@/lib/strings";
import { saveDayCookingChange } from "../../meals/actions";
import { reviseRecipeByVoice, saveRecipe, saveRecipeCookingChange } from "../actions";
import { useListen } from "../use-listen";

const t = strings.recipes.form;

/**
 * The microphone by a recipe's title: say what to change, and Claude changes it. What changed
 * shows under the title with "Gem" and "Annuller"; nothing is saved before "Gem".
 */
/** What is changed: a saved recipe, or, in Lav mad, a saved recipe's or a day's cooking. */
export type VoiceTarget = { recipe: string } | { cookRecipe: string } | { cookDay: string };

function store(target: VoiceTarget, draft: RecipeDraft) {
  const { servings, ingredients, steps } = draft;
  if ("recipe" in target) return saveRecipe(target.recipe, draft);
  if ("cookRecipe" in target) return saveRecipeCookingChange(target.cookRecipe, { servings, ingredients, steps });
  return saveDayCookingChange(target.cookDay, { servings, ingredients, steps });
}

export function RecipeVoice({ target, draft, large = false }: { target: VoiceTarget; draft: RecipeDraft; large?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ summary: string; draft: RecipeDraft } | null>(null);
  const [failed, setFailed] = useState("");
  const { canListen, listening, heard, problem, toggle, clear } = useListen(revise);

  async function revise(text: string) {
    setBusy(true);
    setFailed("");
    // A second message builds on the first, still unsaved, change.
    const revised = await reviseRecipeByVoice(result?.draft ?? draft, text);
    setBusy(false);
    if ("error" in revised) {
      setFailed(t.voiceFailed);
      return;
    }
    setResult(revised);
  }

  async function save() {
    if (!result) return;
    setBusy(true);
    const saved = await store(target, result.draft);
    setBusy(false);
    if ("error" in saved) {
      setFailed(t.saveFailed);
      return;
    }
    setResult(null);
    clear();
    router.refresh();
  }

  if (!canListen) return null;
  const note = problem || failed;
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={listening}
        aria-label={busy ? t.voiceWorking : listening ? t.voiceListening : t.voice}
        title={t.voice}
        className={`relative flex ${large ? "size-14" : "size-12"} shrink-0 items-center justify-center rounded-full transition disabled:opacity-70 ${
          listening ? "bg-red-700 text-white" : "text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100"
        } ${busy ? "ai-busy ring-0" : ""}`}
      >
        {listening ? <span aria-hidden className="size-3.5 animate-pulse rounded-full bg-white" /> : <MicIcon />}
      </button>
      {(listening || busy || heard || note || result) && (
        // Under the title row, the full width of the header.
        <div className={`order-last col-span-full basis-full space-y-1.5 ${large ? "text-lg" : "text-sm"}`} aria-live="polite">
          {heard && !note && <p className="text-stone-700 italic">“{heard}”</p>}
          {busy && <p className="text-stone-500">{t.voiceWorking}</p>}
          {note && <p className="text-red-700">{note}</p>}
          {result && !busy && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-mint/15 px-3 py-2 text-stone-800 ring-1 ring-mint/50">
              <span className="basis-full">{result.summary}</span>
              <button
                type="button"
                onClick={save}
                className="min-h-10 rounded-lg bg-lilac px-4 font-semibold text-night hover:bg-lilac/90"
              >
                {t.save}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  clear();
                }}
                className="min-h-10 rounded-lg px-3 font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
              >
                {t.discard}
              </button>
            </p>
          )}
        </div>
      )}
    </>
  );
}

function MicIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-6 fill-none stroke-current stroke-[1.7]">
      <rect x="7" y="2.5" width="6" height="10" rx="3" />
      <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" strokeLinecap="round" />
    </svg>
  );
}
