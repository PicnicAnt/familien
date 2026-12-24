import type { ReactNode } from "react";

/**
 * One icon per page, used everywhere the page shows: in the menu, on the buttons that lead
 * to it and beside its heading. Line icons on a 24 grid, in the list icons' style.
 */
const PATHS = {
  overview: <path d="M3 11l9-8 9 8v10H3z" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  meals: (
    <>
      <path d="M4 13h16a8 8 0 0 1-16 0z" />
      <path d="M12 3v5M8 5v3M16 5v3" />
    </>
  ),
  stores: (
    <>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  recipes: <path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1Z" />,
  members: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-1a6 6 0 0 1 12 0v1" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M17.5 14.5a4.5 4.5 0 0 1 3.5 4.4v1.1" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
    </>
  ),
  usage: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  weather: (
    <>
      <path d="M8 19h9a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.2 11.6 3.8 3.8 0 0 0 8 19z" />
      <path d="M4 8.5a4 4 0 0 1 5-3.6M5 2.5l.8 1.6M1.5 6l1.7.7" />
    </>
  ),
  releases: <path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z" />,
  docs: <path d="M4 4h10l6 6v10H4zM14 4v6h6M8 13h8M8 17h6" />,
  access: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M17 6l3 3M15 8l2 2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type PageIconName = keyof typeof PATHS;

export function PageIcon({ page, size = 22, className }: { page: PageIconName; size?: number; className?: string }) {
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
      className={className}
    >
      {PATHS[page]}
    </svg>
  );
}

/**
 * A page's heading with its icon in front. `icon` is a page's name, or any icon (a list's
 * own). The icon is decoration: the heading reads as its text.
 */
export function PageTitle({
  icon,
  children,
  className = "",
}: {
  icon: PageIconName | ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <h1 className={`flex min-w-0 items-center gap-2.5 text-2xl font-semibold tracking-tight ${className}`}>
      <span aria-hidden className="flex shrink-0 text-lilac">
        {typeof icon === "string" && icon in PATHS ? <PageIcon page={icon as PageIconName} size={26} /> : icon}
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </h1>
  );
}
