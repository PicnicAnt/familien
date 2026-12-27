import { useEffect, useRef, type RefObject } from "react";

/** Closes an open menu on a tap outside it (`onOutside`) or Escape (`onEscape`, else the same). */
export function useDismiss(open: boolean, menu: RefObject<HTMLElement | null>, onOutside: () => void, onEscape = onOutside) {
  const latest = useRef({ onOutside, onEscape });
  useEffect(() => {
    latest.current = { onOutside, onEscape };
  });
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) latest.current.onOutside();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") latest.current.onEscape();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, menu]);
}
