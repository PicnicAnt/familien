"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ListIcon } from "@/components/list-icons";
import { Bone } from "@/components/skeleton";
import type { ListLink } from "@/lib/lists";
import { strings } from "@/lib/strings";

/**
 * All lists as a row of chips at the top of a list, so any list is one tap away. It lives
 * in the lists' layout, so it stays put while another list loads.
 */
export function ListSwitcher({ lists }: { lists: ListLink[] | null }) {
  const pathname = usePathname();
  const currentId = /^\/lists\/([^/]+)/.exec(pathname)?.[1];
  // Not on the page with all lists.
  if (!currentId) return null;
  // Still loading (null): a placeholder of the same height.
  if (!lists) return <Bone className="h-10 w-full rounded-full" />;
  return (
    <nav aria-label={strings.lists.switcher} className="-mx-4 overflow-x-auto px-4 pb-1">
      <ul className="flex w-max gap-2">
        {/* First: all lists, where a new one is made too. */}
        <li>
          <Link
            href="/lists"
            aria-label={strings.lists.allLists}
            className="sky-chip flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium"
          >
            <ListIcon icon="list" size={16} />
            {strings.nav.lists}
          </Link>
        </li>
        {lists.map((list) => (
          <li key={list.id}>
            <Link
              href={`/lists/${list.id}`}
              prefetch
              aria-current={list.id === currentId ? "page" : undefined}
              className={`flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ring-1 ${
                list.id === currentId
                  ? "bg-lilac text-night ring-lilac"
                  : "bg-night/50 text-stone-700 ring-[rgba(255,255,255,0.12)] backdrop-blur-md hover:bg-night/80"
              }`}
            >
              <ListIcon icon={list.icon} size={16} />
              {list.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
