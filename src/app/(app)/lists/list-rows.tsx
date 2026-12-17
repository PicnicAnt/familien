"use client";

import Link from "next/link";
import { useLiveLists, type ListCount } from "@/components/live-lists";
import { strings } from "@/lib/strings";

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
            className="flex items-center justify-between rounded-2xl bg-white px-5 py-4 shadow-sm ring-1 ring-stone-200 hover:bg-stone-50"
          >
            <div>
              <p className="font-medium">{list.name}</p>
              <p className="text-xs text-stone-500">{strings.lists.types[list.type]}</p>
            </div>
            <span className="text-sm text-stone-500">{strings.lists.openItems(list.openCount)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
