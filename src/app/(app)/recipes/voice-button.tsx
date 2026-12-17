"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { strings } from "@/lib/strings";

const t = strings.recipes.form;

/** The browser's speech recognition (Chrome has it as webkitSpeechRecognition). */
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const noChange = () => () => {};

/**
 * "Ret med tale": listens in Danish and hands what was said to `onMessage` (Claude changes the
 * recipe). Where the browser can't listen, or the kitchen is loud, the message can be typed.
 */
export function VoiceButton({ busy, onMessage }: { busy: boolean; onMessage: (text: string) => void }) {
  const canListen = useSyncExternalStore(noChange, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState("");
  const [typed, setTyped] = useState("");
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  function send() {
    if (typed.trim().length < 2 || busy) return;
    onMessage(typed.trim());
    setTyped("");
  }

  function listen() {
    const Recognition = recognitionClass();
    if (!Recognition) return;
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const listener = new Recognition();
    listener.lang = "da-DK";
    listener.interimResults = true;
    listener.continuous = false;
    let text = "";
    listener.onresult = (event) => {
      text = Array.from(event.results, (result) => result[0].transcript).join(" ");
      setHeard(text);
    };
    listener.onerror = (event) => {
      setProblem(event.error === "not-allowed" || event.error === "service-not-allowed" ? t.voiceNotAllowed : t.voiceNotHeard);
    };
    listener.onend = () => {
      setListening(false);
      recognition.current = null;
      if (text.trim().length > 1) onMessage(text.trim());
    };
    recognition.current = listener;
    setHeard("");
    setProblem("");
    setListening(true);
    listener.start();
  }

  return (
    <div className="space-y-2 rounded-2xl bg-stone-100/60 p-3.5 ring-1 ring-stone-200">
      {canListen && (
        <button
          type="button"
          onClick={listen}
          disabled={busy}
          aria-pressed={listening}
          className={`relative flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-semibold transition disabled:opacity-60 ${
            listening ? "bg-red-700 text-white" : "bg-night/60 text-stone-900 ring-1 ring-stone-300 hover:bg-stone-100"
          } ${busy ? "ai-busy" : ""}`}
        >
          {listening ? <span aria-hidden className="size-3 animate-pulse rounded-full bg-white" /> : <MicIcon />}
          {busy ? t.voiceWorking : listening ? t.voiceListening : t.voice}
        </button>
      )}
      {(heard || problem) && (
        <p className={`text-sm ${problem ? "text-red-700" : "text-stone-700 italic"}`} aria-live="polite">
          {problem || `“${heard}”`}
        </p>
      )}
      {/* Inside the recipe's form, so no form of its own: Enter sends this message, not the recipe. */}
      <div className="flex gap-2">
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            send();
          }}
          placeholder={canListen ? t.voiceOrType : t.voiceType}
          aria-label={t.voiceType}
          maxLength={1000}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-3 py-2 text-sm ring-1 ring-stone-300 outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-lilac"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || typed.trim().length < 2}
          className="shrink-0 rounded-lg px-3 text-sm font-medium text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-40"
        >
          {t.voiceSend}
        </button>
      </div>
      <p className="text-xs text-stone-500">{t.voiceHint}</p>
    </div>
  );
}

function MicIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-5 fill-none stroke-current stroke-[1.8]">
      <rect x="7" y="2.5" width="6" height="10" rx="3" />
      <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" strokeLinecap="round" />
    </svg>
  );
}
