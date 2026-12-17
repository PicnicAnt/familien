"use client";

import { useEffect } from "react";

/** Opens the folded section a link points at (#find-shop from Forbrug) and scrolls to it. */
export function OpenFromHash() {
  useEffect(() => {
    function open() {
      const id = decodeURIComponent(location.hash.slice(1));
      const section = id ? document.getElementById(id) : null;
      if (!(section instanceof HTMLDetailsElement)) return;
      section.open = true;
      section.scrollIntoView({ block: "start" });
    }
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
