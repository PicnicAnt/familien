"use client";

import Link from "next/link";
import { Card } from "@/components/card";
import { ListIcon } from "@/components/list-icons";
import { useLiveLists, type ShoppingPreview } from "@/components/live-lists";
import { splitAmount } from "@/lib/item-amount";
import { strings } from "@/lib/strings";

/** The overview's shopping lists, kept up to date with other phones' changes. */
export function ShoppingCards({ initial }: { initial: ShoppingPreview[] }) {
  const shoppingLists = useLiveLists("shopping", initial);
  if (shoppingLists.length === 0) {
    return (
      <Card title={strings.overview.shopping} icon={<ListIcon icon="basket" size={20} />}>
        <p className="text-sm text-stone-500">{strings.overview.noShoppingList}</p>
      </Card>
    );
  }
  return shoppingLists.map((list) => (
    <Card
      key={list.id}
      title={list.name}
      icon={<ListIcon icon={list.icon} size={20} />}
      action={
        <Link href={`/lists/${list.id}`} className="text-sm font-medium text-lilac hover:underline">
          {strings.overview.openItems(list.openCount)}
        </Link>
      }
    >
      {list.preview.length > 0 && (
        <Link href={`/lists/${list.id}`} className="flex flex-wrap items-center gap-1.5">
          {list.preview.map((item) => {
            const { name, amount, maybe } = splitAmount(item.text);
            return (
            <span key={item.id} className="rounded-full bg-stone-100/80 px-3 py-1.5 text-sm">
              {name}
              {item.emoji && <span className="ml-1">{item.emoji}</span>}
              {maybe && <span className="ml-1.5 text-stone-500">{strings.lists.maybe}</span>}
              {amount && <span className="ml-1.5 text-lilac tabular-nums">{amount}</span>}
            </span>
            );
          })}
          {list.openCount > list.preview.length && (
            <span className="px-1 text-sm text-stone-500">
              {strings.overview.more(list.openCount - list.preview.length)}
            </span>
          )}
        </Link>
      )}
    </Card>
  ));
}
