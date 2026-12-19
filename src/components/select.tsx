"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type SelectOption<T extends string = string> = {
  value: T;
  label: string;
  /** An emoji or a small picture shown before the label, in the list and when chosen. */
  icon?: ReactNode;
  hint?: string;
};

type Place = { left: number; top: number; minWidth: number; maxHeight: number; up: boolean };

const GAP = 4;
const EDGE = 8;

/**
 * A dropdown for one choice, drawn like the app's other menus instead of the phone's own
 * picker. The list opens in a layer above the page, so a card's edge never clips it; it
 * opens upwards when there is no room below. Keyboard: arrows, Home/End, a letter, Enter,
 * Escape. With `name` it also sends its value in a form.
 */
export function Select<T extends string>({
  options,
  value: controlled,
  defaultValue,
  onChange,
  name,
  "aria-label": ariaLabel,
  "aria-labelledby": labelledBy,
  className = "",
  compact = false,
}: {
  options: SelectOption<T>[];
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
  name?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  /** Classes for the closed field: its frame, width and padding. */
  className?: string;
  /** Tighter, for a field that shares a line with buttons. */
  compact?: boolean;
}) {
  const id = useId();
  const [own, setOwn] = useState<T | undefined>(defaultValue);
  const value = controlled ?? own ?? options[0]?.value;
  const chosen = options.find((option) => option.value === value) ?? options[0];

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const measure = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom - GAP - EDGE;
    const above = box.top - GAP - EDGE;
    const wanted = Math.min(320, (list.current?.scrollHeight ?? 320) + 2);
    const up = below < wanted && above > below;
    const width = list.current?.offsetWidth ?? box.width;
    // Keep it on the screen: shift left when it would run past the right edge.
    const left = Math.max(EDGE, Math.min(box.left, window.innerWidth - EDGE - width));
    setPlace({
      left,
      top: up ? box.top - GAP : box.bottom + GAP,
      minWidth: box.width,
      maxHeight: Math.max(120, Math.min(320, up ? above : below)),
      up,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    // Measured once more after the list has its real width and height.
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !list.current?.contains(target)) setOpen(false);
    };
    // The page moving moves the field: follow it (but not the list's own scrolling).
    const moved = (event: Event) => {
      if (!list.current?.contains(event.target as Node)) measure();
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", moved, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open, measure]);

  // The active option stays in view as the arrows move it.
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
    requestAnimationFrame(() => list.current?.focus({ preventScroll: true }));
  }

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  }

  function pick(index: number) {
    const option = options[index];
    if (!option) return;
    close(true);
    if (option.value === value) return;
    if (controlled === undefined) setOwn(option.value);
    onChange?.(option.value);
  }

  function onListKey(event: React.KeyboardEvent) {
    const last = options.length - 1;
    const move = (to: number) => {
      event.preventDefault();
      setActive(Math.max(0, Math.min(last, to)));
    };
    switch (event.key) {
      case "ArrowDown": return move(active + 1);
      case "ArrowUp": return move(active - 1);
      case "Home": case "PageUp": return move(0);
      case "End": case "PageDown": return move(last);
      case "Enter": case " ":
        event.preventDefault();
        return pick(active);
      case "Escape":
        event.preventDefault();
        return close(true);
      case "Tab":
        return close(false);
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Type the start of an option to jump to it.
      const now = event.timeStamp;
      const text = (now - typed.current.at < 700 ? typed.current.text : "") + event.key.toLowerCase();
      typed.current = { text, at: now };
      const found = options.findIndex((option) => option.label.toLowerCase().startsWith(text));
      if (found >= 0) setActive(found);
    }
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <button
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${chosen?.label ?? ""}` : undefined}
        aria-labelledby={labelledBy ? `${labelledBy} ${id}-value` : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            show();
          }
        }}
        className={`flex min-w-0 items-center text-left outline-none focus-visible:ring-2 focus-visible:ring-lilac ${
          compact ? "gap-1.5" : "gap-2"
        } ${className}`}
      >
        {chosen?.icon && (
          <span aria-hidden className="flex shrink-0 items-center leading-none text-lilac">
            {chosen.icon}
          </span>
        )}
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate">
          {chosen?.label}
        </span>
        <svg aria-hidden viewBox="0 0 20 20"
          className={`size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabel ? undefined : labelledBy}
            aria-activedescendant={`${id}-${active}`}
            onKeyDown={onListKey}
            style={{
              left: place?.left ?? 0,
              top: place?.top ?? 0,
              minWidth: place?.minWidth,
              maxHeight: place?.maxHeight ?? 320,
              transform: place?.up ? "translateY(-100%)" : undefined,
              visibility: place ? "visible" : "hidden",
            }}
            className="fixed z-50 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#0e1530] p-1.5 text-base text-stone-800 shadow-xl outline-none"
          >
            {options.map((option, index) => {
              const selected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={selected}
                  onPointerMove={() => setActive(index)}
                  onClick={() => pick(index)}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5 ${
                    index === active ? "bg-[rgba(255,255,255,0.08)]" : ""
                  }`}
                >
                  {options.some((entry) => entry.icon) && (
                    <span aria-hidden className="flex w-6 shrink-0 items-center justify-center leading-none text-lilac">
                      {option.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={`block ${selected ? "font-semibold" : ""}`}>{option.label}</span>
                    {option.hint && <span className="block text-xs text-stone-500">{option.hint}</span>}
                  </span>
                  <svg aria-hidden viewBox="0 0 20 20"
                    className={`size-4 shrink-0 fill-none stroke-lilac stroke-[2.5] ${selected ? "" : "invisible"}`}
                  >
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
