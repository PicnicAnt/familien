"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { strings } from "@/lib/strings";

const links = [
  { href: "/", label: strings.nav.overview },
  { href: "/calendar", label: strings.nav.calendar },
  { href: "/lists", label: strings.nav.lists },
  { href: "/meals", label: strings.nav.meals },
  { href: "/stores", label: strings.nav.stores },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Navigation links. Rendered as a top bar on desktop and a bottom bar on phones. */
export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  const pathname = usePathname();

  if (variant === "top") {
    return (
      <nav className="hidden gap-1 sm:flex">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              isActive(pathname, link.href)
                ? "bg-stone-900 text-white"
                : "text-stone-600 hover:bg-stone-200"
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
          className={`py-3 text-center text-sm font-medium ${
            isActive(pathname, link.href) ? "text-stone-900" : "text-stone-500"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
