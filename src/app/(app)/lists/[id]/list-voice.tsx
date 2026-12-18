"use client";

import { useState } from "react";
import { VoiceShell } from "@/components/voice-shell";
import type { ListVoiceChange } from "@/lib/list-voice";
import { strings } from "@/lib/strings";
import { useListen } from "../../recipes/use-listen";
import { planListVoiceChange } from "../actions";

const t = strings.lists;

/**
 * The list's microphone, beside Rediger: say what to change ("tilføj mælk og fjern bananerne"),
 * and Claude works out the change. It shows under the list's name with Gem and Annuller; nothing
 * changes before Gem, and then the list shows it at once (`onSave` saves it, or rolls it back).
 */
export function ListVoice({
  listId,
  onSave,
  buttonSlot,
  messageSlot,
}: {
  listId: string;
  onSave: (change: ListVoiceChange) => void;
  /** Beside Rediger, and the line under the list's name (see ListHeader). */
  buttonSlot?: Element | null;
  messageSlot?: Element | null;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ summary: string; change: ListVoiceChange } | null>(null);
  const [failed, setFailed] = useState("");
  const { canListen, listening, heard, problem, toggle, clear } = useListen(plan);

  async function plan(text: string) {
    setBusy(true);
    setFailed("");
    const planned = await planListVoiceChange(listId, text).catch(() => ({ error: true }) as const);
    setBusy(false);
    if ("error" in planned) {
      setFailed(t.voiceFailed);
      return;
    }
    setResult(planned);
  }

  if (!canListen) return null;
  return (
    <VoiceShell
      listening={listening}
      busy={busy}
      heard={heard}
      note={problem || failed}
      summary={result?.summary ?? null}
      compact
      buttonSlot={buttonSlot}
      messageSlot={messageSlot}
      labels={{ voice: t.voice, listening: t.voiceListening, working: t.voiceWorking, save: t.voiceSave, discard: t.voiceDiscard }}
      onToggle={toggle}
      onSave={() => {
        if (!result) return;
        onSave(result.change);
        setResult(null);
        clear();
      }}
      onDiscard={() => {
        setResult(null);
        setFailed("");
        clear();
      }}
    />
  );
}
