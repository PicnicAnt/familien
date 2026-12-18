"use client";

import { createPortal } from "react-dom";

/**
 * The parts of "Ret med tale" that look the same everywhere: the rainbow microphone, and under it
 * what was heard, the work going on, a problem, and what will change with Gem and Annuller.
 * The message goes on its own line under the row the microphone sits in.
 */
export function VoiceShell({
  listening,
  busy,
  heard,
  note,
  summary,
  large = false,
  compact = false,
  labels,
  onToggle,
  onSave,
  onDiscard,
  buttonSlot,
  messageSlot,
}: {
  listening: boolean;
  busy: boolean;
  heard: string;
  /** A problem to show (in red). */
  note: string;
  /** What will change, once worked out; Gem and Annuller go with it. */
  summary: string | null;
  large?: boolean;
  /** A little smaller, to sit in a row of buttons (lists). */
  compact?: boolean;
  labels: { voice: string; listening: string; working: string; save: string; discard: string };
  onToggle: () => void;
  onSave: () => void;
  onDiscard: () => void;
  /** Where to put the microphone and the message, when not where the component is (see ListVoice). */
  buttonSlot?: Element | null;
  messageSlot?: Element | null;
}) {
  const button = (
    <>
      <button
        type="button"
        onClick={onToggle}
        disabled={busy}
        aria-pressed={listening}
        aria-label={busy ? labels.working : listening ? labels.listening : labels.voice}
        title={labels.voice}
        className={`relative flex ${
          compact ? "size-10 flex-none!" : large ? "size-14" : "size-12"
        } shrink-0 items-center justify-center rounded-full transition disabled:opacity-70 ${
          listening ? "bg-red-700 text-white" : "text-stone-800 hover:bg-stone-100"
        } ${busy ? "ai-busy" : ""}`}
      >
        {listening ? <span aria-hidden className="size-3.5 animate-pulse rounded-full bg-white" /> : <MicIcon small={compact} />}
      </button>
    </>
  );
  const message = (
    <>
      {(listening || busy || heard || note || summary) && (
        <div className={`order-last col-span-full basis-full space-y-1.5 text-left ${large ? "text-lg" : "text-sm"}`} aria-live="polite">
          {heard && !note && <p className="text-stone-700 italic">“{heard}”</p>}
          {busy && <p className="text-stone-500">{labels.working}</p>}
          {note && <p className="text-red-700">{note}</p>}
          {summary && !busy && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-mint/15 px-3 py-2 text-stone-800 ring-1 ring-mint/50">
              <span className="basis-full">{summary}</span>
              <button
                type="button"
                onClick={onSave}
                className="min-h-10 rounded-lg bg-lilac px-4 font-semibold text-night hover:bg-lilac/90"
              >
                {labels.save}
              </button>
              <button
                type="button"
                onClick={onDiscard}
                className="min-h-10 rounded-lg px-3 font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
              >
                {labels.discard}
              </button>
            </p>
          )}
        </div>
      )}
    </>
  );
  return (
    <>
      {buttonSlot ? createPortal(button, buttonSlot) : button}
      {messageSlot ? createPortal(message, messageSlot) : message}
    </>
  );
}

function MicIcon({ small = false }: { small?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`ai-icon ${small ? "size-5" : "size-6"} fill-none stroke-current stroke-[1.7]`}>
      <rect x="7" y="2.5" width="6" height="10" rx="3" />
      <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" strokeLinecap="round" />
    </svg>
  );
}
