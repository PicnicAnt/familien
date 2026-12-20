"use client";

import { useEffect, useLayoutEffect, type ReactNode } from "react";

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

  // Before the screen is drawn: the other one shuts in the same frame as this one opens, so two
  // folds never show open at once, and the page's bottom doesn't jump between two of a size.
  useLayoutEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent(ACCORDION_EVENT, { detail: { group, id } }));
  }, [open, group, id]);
}

/**
 * Content that folds open: rendered only while open, fading in (the .fold animation in
 * globals.css, as for a <details>). It folds shut at once.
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
  if (!open) return null;
  return (
    <div id={id} className={`fold ${className}`}>
      {children}
    </div>
  );
}
