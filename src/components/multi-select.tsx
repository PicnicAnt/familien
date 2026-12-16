"use client";

import { useEffect, useId, useRef, useState } from "react";
import { strings } from "@/lib/strings";

export type MultiSelectOption = { value: string; label: string; emoji?: string; hint?: string };

/**
 * A dropdown with a checkbox per option. Closed, it shows what is picked; it closes on a
 * tap outside or Escape.
 */
export function MultiSelect({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const picked = options.filter((option) => value.includes(option.value));
  const toggle = (option: string) =>
    onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option]);

  return (
    <div ref={root} className="relative">
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label`}
        onClick={() => setOpen(!open)}
        className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-xl border border-stone-300 px-3 py-2 text-left text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {picked.length === 0 ? (
            <span className="text-stone-500">{strings.multiSelect.none}</span>
          ) : (
            picked.map((option) => (
              <span key={option.value} className="rounded-full bg-[rgba(255,255,255,0.08)] px-2 py-0.5 text-sm">
                {option.emoji} {option.label}
              </span>
            ))
          )}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
          className={`shrink-0 text-stone-500 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul
          id={`${id}-list`}
          aria-labelledby={`${id}-label`}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#0e1530] p-1.5 shadow-xl"
        >
          {options.map((option) => (
            <li key={option.value}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5 hover:bg-[rgba(255,255,255,0.06)]">
                <input
                  type="checkbox"
                  checked={value.includes(option.value)}
                  onChange={() => toggle(option.value)}
                  className="size-5 shrink-0 accent-[#c9baff]"
                />
                <span aria-hidden className="w-6 text-center">
                  {option.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block">{option.label}</span>
                  {option.hint && <span className="block text-xs text-stone-500">{option.hint}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
