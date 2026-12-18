"use client";

import { useEffect, useState, type ReactNode } from "react";

const ACCORDION_EVENT = "fold-accordion";

/**
 * Folds that belong together open one at a time, like an accordion: when this one opens,
 * the others in the group are told to close. (For <details>, the name attribute does it.)
 */
export function useAccordion(group: string, id: string, open: boolean, close: () => void) {
  useEffect(() => {
    const onOpened = (event: Event) => {
      const opened = (event as CustomEvent<{ group: string; id: string }>).detail;
      if (opened.group === group && opened.id !== id) close();
    };
    window.addEventListener(ACCORDION_EVENT, onOpened);
    return () => window.removeEventListener(ACCORDION_EVENT, onOpened);
  }, [group, id, close]);

  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent(ACCORDION_EVENT, { detail: { group, id } }));
  }, [open, group, id]);
}

/** How long folding takes (ms), as in the .fold animations in globals.css. */
const DURATION = 90;

/**
 * Content that folds open and shut quickly. It is only rendered while open, and for the
 * moment it takes to fold shut. (A <details> folds by itself, see globals.css.)
 */
export function Fold({
  open,
  className = "",
  id,
  children,
}: {
  open: boolean;
  className?: string;
  id?: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(open);
  // Opening shows it at once (set while rendering, so there is no empty frame first).
  if (open && !shown) setShown(true);

  useEffect(() => {
    if (open || !shown) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setShown(false), reduced ? 0 : DURATION);
    return () => clearTimeout(timer);
  }, [open, shown]);

  if (!shown) return null;
  return (
    <div id={id} data-open={open} className={`fold ${className}`}>
      {children}
    </div>
  );
}
