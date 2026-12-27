"use client";

import { useEffect } from "react";

/** Opens the folded section a link points at (#find-shop from Forbrug), or the one around it (#tjek), and scrolls to it. */
export function OpenFromHash() {
  useEffect(() => {
    function open() {
      const id = decodeURIComponent(location.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      const section = target?.closest("details");
      if (!target || !section) return;
      section.open = true;
      target.scrollIntoView({ block: "start" });
    }
    /** The same link again changes no hash, but its section may have been folded since. */
    function again(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link?.hash && link.hash === location.hash && link.pathname === location.pathname) open();
    }
    open();
    window.addEventListener("hashchange", open);
    document.addEventListener("click", again);
    return () => {
      window.removeEventListener("hashchange", open);
      document.removeEventListener("click", again);
    };
  }, []);
  return null;
}
