"use client";

import Link from "next/link";
import { useLiveLists, type ListCount } from "@/components/live-lists";
import { strings } from "@/lib/strings";
import { ListIcon } from "@/components/list-icons";

/** Every list with its open count, kept up to date with other phones' changes. */
export function ListRows({ initial }: { initial: ListCount[] }) {
  const lists = useLiveLists("lists", initial);
  if (lists.length === 0) return <p className="text-stone-500">{strings.lists.empty}</p>;
  return (
    <ul className="space-y-2">
      {lists.map((list) => (
        <li key={list.id}>
          <Link
            href={`/lists/${list.id}`}
            className="flex items-center gap-3 rounded-2xl bg-white py-4 pr-5 pl-4 shadow-sm ring-1 ring-stone-200 hover:bg-stone-50"
          >
            {/* The list's own icon, chosen under Rediger (the same as in the menu). */}
            <span
              role="img"
              aria-label={strings.lists.types[list.type]}
              title={strings.lists.types[list.type]}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[rgba(255,255,255,0.06)] text-lilac"
            >
              <ListIcon icon={list.icon} size={20} />
            </span>
            <p className="min-w-0 flex-1 truncate font-medium">{list.name}</p>
            <span className="shrink-0 text-sm text-stone-500">{strings.lists.openItems(list.openCount)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
