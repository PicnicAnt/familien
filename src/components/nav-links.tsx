"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ListIcon } from "@/components/list-icons";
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
  calendar: icon(
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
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

export type MenuList = { id: string; name: string; icon: string };

const within = (pathname: string, ...prefixes: string[]) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

/**
 * The menu. Lists marked "Vis i menuen" come right after the overview, by their own name
 * and icon; the other lists are a tap away from any list. With none marked, "Lister".
 */
function menu(lists: MenuList[], pathname: string) {
  const listLinks =
    lists.length > 0
      ? lists.map((list) => ({
          href: `/lists/${list.id}`,
          label: list.name,
          icon: <ListIcon icon={list.icon} />,
          active: within(pathname, `/lists/${list.id}`),
        }))
      : [{ href: "/lists", label: strings.nav.lists, icon: <ListIcon icon="list" />, active: within(pathname, "/lists") }];
  return [
    { href: "/", label: strings.nav.overview, icon: ICONS.overview, active: pathname === "/" },
    ...listLinks,
    { href: "/calendar", label: strings.nav.calendar, icon: ICONS.calendar, active: within(pathname, "/calendar") },
    { href: "/meals", label: strings.nav.meals, icon: ICONS.meals, active: within(pathname, "/meals", "/recipes") },
    { href: "/stores", label: strings.nav.stores, icon: ICONS.stores, active: within(pathname, "/stores") },
  ];
}

const STORAGE_KEY = "menu-lists";
const noSubscribe = () => () => {};

/**
 * The menu's lists as last shown, so the menu looks the same while the page's frame waits
 * for the login check (the lists are only read after it). Null on the server.
 */
function useRememberedLists(lists: MenuList[] | null): MenuList[] {
  const stored = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(STORAGE_KEY),
    () => null,
  );
  useEffect(() => {
    if (lists) localStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
  }, [lists]);
  if (lists) return lists;
  try {
    return stored ? (JSON.parse(stored) as MenuList[]) : [];
  } catch {
    return [];
  }
}

/**
 * Navigation links. Rendered as a top bar on desktop and a bottom bar on phones.
 * `lists` is null while they load: the menu then shows the ones remembered from last time.
 */
export function NavLinks({ variant, lists }: { variant: "top" | "bottom"; lists: MenuList[] | null }) {
  return <NavBar variant={variant} lists={lists} pathname={usePathname()} />;
}

/**
 * The menu in the page's prerendered frame, before the address is known: the same links,
 * none marked as the current page yet.
 */
export function NavFrame({ variant }: { variant: "top" | "bottom" }) {
  return <NavBar variant={variant} lists={null} pathname="" />;
}

function NavBar({
  variant,
  lists,
  pathname,
}: {
  variant: "top" | "bottom";
  lists: MenuList[] | null;
  pathname: string;
}) {
  const links = menu(useRememberedLists(lists), pathname);

  if (variant === "top") {
    return (
      <nav className="hidden gap-1 rounded-2xl bg-night/50 p-1 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md sm:flex">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            prefetch
            aria-current={link.active ? "page" : undefined}
            className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
              link.active ? "bg-lilac text-night" : "text-stone-600 hover:bg-stone-100"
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
          prefetch
          aria-current={link.active ? "page" : undefined}
          className={`flex min-h-13 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            link.active ? "text-lilac" : "text-stone-500"
          }`}
        >
          {link.icon}
          <span className="max-w-full truncate px-0.5">{link.label}</span>
        </Link>
      ))}
    </nav>
  );
}
