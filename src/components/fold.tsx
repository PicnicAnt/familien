"use client";

import { useEffect, useState, type ReactNode } from "react";

/** How long folding takes (ms), as in the .fold animations in globals.css. */
const DURATION = 140;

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
