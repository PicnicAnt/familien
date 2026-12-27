"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { useDismiss } from "@/components/use-dismiss";
import { strings } from "@/lib/strings";

export type PickerPerson = { id: string; name: string; color: string };

/** The people chosen, as overlapping circles. */
export function AvatarStack({ people, className = "" }: { people: PickerPerson[]; className?: string }) {
  return (
    <span className={`flex -space-x-2 ${className}`}>
      {people.map((person) => (
        <span key={person.id} className="rounded-full ring-2 ring-night">
          <Avatar name={person.name} color={person.color} size="sm" />
        </span>
      ))}
    </span>
  );
}

/**
 * A button that opens a small menu to tick people on and off: who is home for dinner, who does a
 * point in a plan. With `onAdd`, someone who isn't in it can be written at the bottom.
 */
export function PeoplePicker({
  people,
  chosenIds,
  onToggle,
  onAdd,
  maxNameLength,
  label,
  menuLabel,
  className,
  children,
}: {
  people: PickerPerson[];
  chosenIds: string[];
  onToggle: (id: string) => void;
  onAdd?: (name: string) => void;
  maxNameLength?: number;
  /** What the button says to a screen reader. */
  label: string;
  menuLabel: string;
  className: string;
  /** What the button shows. */
  children: (open: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Opens upwards when there is no room below, above the tab bar at the bottom of the screen.
  const [place, setPlace] = useState({ up: false, height: 0 });
  const [name, setName] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  function add() {
    if (name.trim()) onAdd?.(name);
    setName("");
  }

  // A name written but not added yet counts too.
  function close() {
    add();
    setOpen(false);
  }
  useDismiss(open, ref, close, () => setOpen(false));

  return (
    <div ref={ref} className="relative flex shrink-0 items-center">
      <button
        type="button"
        onClick={(event) => {
          if (open) return close();
          const box = event.currentTarget.getBoundingClientRect();
          const below = window.innerHeight - box.bottom - 98;
          const up = below < people.length * 44 + (onAdd ? 64 : 12) && box.top > below;
          setPlace({ up, height: Math.max(200, (up ? box.top : below) - 12) });
          setOpen(true);
        }}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={label}
        className={className}
      >
        {children(open)}
      </button>
      {open && (
        <div
          id={menuId}
          role="group"
          aria-label={menuLabel}
          style={{ maxHeight: place.height }}
          className={`absolute right-0 z-20 flex flex-col rounded-2xl bg-night p-1.5 shadow-xl ring-1 ring-[rgba(255,255,255,0.14)] ${onAdd ? "w-64" : "min-w-48"} ${place.up ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
        >
          <div className="min-h-0 overflow-y-auto">
            {people.map((person) => {
              const chosen = chosenIds.includes(person.id);
              return (
                <label
                  key={person.id}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-sm hover:bg-stone-100"
                >
                  <input type="checkbox" checked={chosen} onChange={() => onToggle(person.id)} className="size-4.5 shrink-0 accent-lilac" />
                  <Avatar name={person.name} color={chosen ? person.color : "#5b6787"} size="sm" />
                  <span className={`min-w-0 break-words ${chosen ? "" : "text-stone-500"}`}>{person.name}</span>
                </label>
              );
            })}
          </div>
          {onAdd && (
            <div className="mt-1 flex shrink-0 gap-1.5 border-t border-stone-100 p-1.5 pt-2.5">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  add();
                }}
                maxLength={maxNameLength}
                enterKeyHint="done"
                autoComplete="off"
                placeholder={strings.plan.otherPerson}
                aria-label={strings.plan.otherPerson}
                className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base"
              />
              <button
                type="button"
                onClick={add}
                disabled={!name.trim()}
                aria-label={strings.lists.addButton}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 hover:bg-stone-200 disabled:opacity-50"
              >
                <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
                  <path d="M10 4v12M4 10h12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
