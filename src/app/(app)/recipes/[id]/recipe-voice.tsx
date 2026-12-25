"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RecipeDraft } from "@/lib/recipe-draft";
import { strings } from "@/lib/strings";
import { saveDayCookingChange } from "../../meals/actions";
import { reviseRecipeByVoice, saveRecipe, saveRecipeCookingChange } from "../actions";
import { useListen } from "../use-listen";
import { VoiceShell } from "@/components/voice-shell";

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

export function RecipeVoice({
  target,
  draft,
  large = false,
  onSaving,
}: {
  target: VoiceTarget;
  draft: RecipeDraft;
  large?: boolean;
  /**
   * Shows the change at once: called with the new recipe when "Gem" is tapped, and with null
   * when the server then fails (the page goes back to what was saved).
   */
  onSaving?: (draft: RecipeDraft | null) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ summary: string; draft: RecipeDraft } | null>(null);
  const [failed, setFailed] = useState("");
  const { canListen, listening, heard, problem, toggle, clear } = useListen(revise);

  async function revise(text: string) {
    setBusy(true);
    setFailed("");
    // A second message builds on the first, still unsaved, change.
    const revised = await reviseRecipeByVoice(result?.draft ?? draft, text).catch(() => ({ error: true }) as const);
    setBusy(false);
    if ("error" in revised) {
      setFailed(t.voiceFailed);
      return;
    }
    setResult(revised);
  }

  async function save() {
    if (!result) return;
    // Shown right away; the message closes while the server saves.
    const pending = result;
    setResult(null);
    clear();
    setFailed("");
    onSaving?.(pending.draft);
    const saved = await store(target, pending.draft).catch(() => ({ error: true }) as const);
    if ("error" in saved) {
      // Rolled back: the page shows what is saved, and the change can be saved again.
      onSaving?.(null);
      setResult(pending);
      setFailed(t.saveFailed);
      return;
    }
    router.refresh();
  }

  if (!canListen) return null;
  return (
    <VoiceShell
      listening={listening}
      busy={busy}
      heard={heard}
      note={problem || failed}
      summary={result?.summary ?? null}
      large={large}
      labels={{ voice: t.voice, listening: t.voiceListening, working: t.voiceWorking, save: t.save, discard: t.discard }}
      onToggle={toggle}
      onSave={save}
      onDiscard={() => {
        setResult(null);
        setFailed("");
        clear();
      }}
    />
  );
}
