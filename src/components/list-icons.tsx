import type { ReactNode } from "react";

/** Icons a list can have in the menu. Stored by key in todo_lists.icon. */
const PATHS: Record<string, ReactNode> = {
  basket: (
    <>
      <path d="M5 7h14l-1.5 12h-11z" />
      <path d="M9 7a3 3 0 0 1 6 0" />
    </>
  ),
  check: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M8 12l3 3 5-6" />
    </>
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  home: <path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  gift: (
    <>
      <rect x="3" y="8" width="18" height="13" rx="2" />
      <path d="M3 12h18M12 8v13M12 8c-2-4-6-4-6-1.5S10 8 12 8zM12 8c2-4 6-4 6-1.5S14 8 12 8z" />
    </>
  ),
  box: (
    <>
      <path d="M3 8l9-5 9 5v8l-9 5-9-5z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  tool: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />,
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 19V5" />
    </>
  ),
  paw: (
    <>
      <circle cx="7" cy="9" r="1.8" />
      <circle cx="12" cy="6.5" r="1.8" />
      <circle cx="17" cy="9" r="1.8" />
      <path d="M12 12c-3 0-5.5 3.5-5.5 5.5 0 1.5 1.5 2.5 3 2 1-.3 1.7-.6 2.5-.6s1.5.3 2.5.6c1.5.5 3-.5 3-2 0-2-2.5-5.5-5.5-5.5z" />
    </>
  ),
  flag: <path d="M5 21V4h14l-3.5 4.5L19 13H5" />,
  plane: <path d="M10.5 13.5L3 11l1.5-1.5 8 1L17 6c1-1 3-1.5 3.5-1S20 7.5 19 8.5l-4.5 4.5 1 8L14 22.5l-2.5-7.5" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
};

/** More icons in the same style, for the choices in dropdowns. */
const MORE_PATHS: Record<string, ReactNode> = {
  bolt: <path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />,
  pan: (
    <>
      <circle cx="10" cy="13" r="6" />
      <path d="M16 13h6" />
    </>
  ),
  pot: (
    <>
      <path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path d="M2 10h20M9 6.5c0-1.5 1-1.5 1-3M14 6.5c0-1.5 1-1.5 1-3" />
    </>
  ),
  takeaway: (
    <>
      <path d="M5 9h14l-1.5 11h-11z" />
      <path d="M8 9l1-5h6l1 5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  today: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <circle cx="12" cy="15.5" r="1.5" />
    </>
  ),
  newspaper: (
    <>
      <path d="M4 5h13v13a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z" />
      <path d="M17 9h3v9a2 2 0 0 1-4 0M8 9h5M8 13h5M8 16h3" />
    </>
  ),
  repeat: <path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />,
  tag: (
    <>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
      <circle cx="8" cy="8" r="1.5" />
    </>
  ),
  az: <path d="M3 17l3.5-10L10 17M4.2 13.5h4.6M14 7h6l-6 10h6" />,
};

export const LIST_ICONS = Object.keys(PATHS);
export const DEFAULT_LIST_ICON = "list";

export function ListIcon({ icon, size = 22 }: { icon: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[icon] ?? MORE_PATHS[icon] ?? PATHS[DEFAULT_LIST_ICON]}
    </svg>
  );
}
