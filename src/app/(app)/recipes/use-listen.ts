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
 * Listens in Danish (start it from a tap) and hands what was said to `onText`. `heard` is the
 * words so far, `problem` a Danish message when the microphone was refused or nothing was heard.
 */
export function useListen(onText: (text: string) => void) {
  const canListen = useSyncExternalStore(noChange, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState("");
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  /** Starts listening, or stops early (what was heard is still used). */
  function toggle() {
    const Recognition = recognitionClass();
    if (!Recognition) return;
    if (recognition.current) {
      recognition.current.stop();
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
      if (text.trim().length > 1) onText(text.trim());
    };
    recognition.current = listener;
    setHeard("");
    setProblem("");
    setListening(true);
    listener.start();
  }

  /** Forgets what was heard, once it has been dealt with. */
  function clear() {
    setHeard("");
    setProblem("");
  }

  return { canListen, listening, heard, problem, toggle, clear };
}
