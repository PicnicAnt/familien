"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { strings } from "@/lib/strings";

/** The menu. The shopping list comes right after the overview: it is the most used page. */
function menu(shoppingHref: string) {
  return [
    { href: "/", label: strings.nav.overview },
    { href: shoppingHref, label: strings.nav.shopping },
    { href: "/calendar", label: strings.nav.calendar },
    { href: "/lists", label: strings.nav.lists },
    { href: "/meals", label: strings.nav.meals },
    { href: "/stores", label: strings.nav.stores },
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
      <nav className="hidden gap-1 sm:flex">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={link.href === active ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              link.href === active ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-200"
            }`}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-flow-col auto-cols-fr border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.href === active ? "page" : undefined}
          className={`px-0.5 py-3 text-center text-xs font-medium ${
            link.href === active ? "text-stone-900" : "text-stone-500"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
