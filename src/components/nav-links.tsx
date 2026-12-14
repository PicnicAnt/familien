"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { strings } from "@/lib/strings";

const icon = (children: ReactNode) => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

const ICONS = {
  overview: icon(<path d="M3 11l9-8 9 8v10H3z" />),
  shopping: icon(
    <>
      <path d="M5 7h14l-1.5 12h-11z" />
      <path d="M9 7a3 3 0 0 1 6 0" />
    </>,
  ),
  calendar: icon(
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
  lists: icon(<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />),
  meals: icon(
    <>
      <path d="M4 13h16a8 8 0 0 1-16 0z" />
      <path d="M12 3v5M8 5v3M16 5v3" />
    </>,
  ),
  stores: icon(
    <>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>,
  ),
};

/** The menu. The shopping list comes right after the overview: it is the most used page. */
function menu(shoppingHref: string) {
  return [
    { href: "/", label: strings.nav.overview, icon: ICONS.overview },
    { href: shoppingHref, label: strings.nav.shopping, icon: ICONS.shopping },
    { href: "/calendar", label: strings.nav.calendar, icon: ICONS.calendar },
    { href: "/lists", label: strings.nav.lists, icon: ICONS.lists },
    { href: "/meals", label: strings.nav.meals, icon: ICONS.meals },
    { href: "/stores", label: strings.nav.stores, icon: ICONS.stores },
  ];
}

/** The most specific menu entry for the page: on the shopping list, "Indkøb" rather than "Lister". */
function activeHref(pathname: string, hrefs: string[]): string | null {
  const matches = hrefs.filter((href) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`),
  );
  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Navigation links. Rendered as a top bar on desktop and a bottom bar on phones. */
export function NavLinks({ variant, shoppingHref }: { variant: "top" | "bottom"; shoppingHref: string }) {
  const pathname = usePathname();
  const links = menu(shoppingHref);
  const active = activeHref(
    pathname,
    links.map((link) => link.href),
  );

  if (variant === "top") {
    return (
      <nav className="hidden gap-1 rounded-2xl bg-night/50 p-1 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md sm:flex">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={link.href === active ? "page" : undefined}
            className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
              link.href === active ? "bg-lilac text-night" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-flow-col auto-cols-fr border-t border-[rgba(255,255,255,0.08)] bg-[rgba(6,10,24,0.85)] px-1 pt-1 pb-[max(env(safe-area-inset-bottom),0.5rem)] backdrop-blur-md sm:hidden">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.href === active ? "page" : undefined}
          className={`flex min-h-13 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            link.href === active ? "text-lilac" : "text-stone-500"
          }`}
        >
          {link.icon}
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
