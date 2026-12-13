"use client";

import Image from "next/image";
import { useMemo, useState, useTransition } from "react";
import { categoryKey } from "@/lib/grocery-sections";
import { formatShortDate, formatStamp } from "@/lib/dates";
import type { StoreStatus } from "@/lib/offers";
import { STORES, formatPrice, storeColor, storeName, type OfferDto } from "@/lib/stores";
import { strings } from "@/lib/strings";
import { refreshAllOffers } from "./actions";

const PAGE_SIZE = 60;

export function OfferBrowser({ offers, status }: { offers: OfferDto[]; status: StoreStatus[] }) {
  const [store, setStore] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [isRefreshing, startRefresh] = useTransition();

  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const offer of offers) result.set(offer.storeId, (result.get(offer.storeId) ?? 0) + 1);
    return result;
  }, [offers]);

  const filtered = useMemo(() => {
    const words = categoryKey(query).split(" ").filter(Boolean);
    return offers.filter((offer) => {
      if (store && offer.storeId !== store) return false;
      if (words.length === 0) return true;
      const haystack = categoryKey(`${offer.heading} ${offer.description}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [offers, store, query]);

  const failed = status.filter((entry) => entry.error);
  const newest = status
    .map((entry) => entry.syncedAt)
    .filter((value): value is string => value !== null)
    .sort()
    .at(-1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label={strings.stores.title}>
        <FilterChip active={store === null} onClick={() => setStore(null)}>
          {strings.stores.all} <span className="text-stone-400">{offers.length}</span>
        </FilterChip>
        {STORES.map((entry) => (
          <FilterChip
            key={entry.id}
            active={store === entry.id}
            onClick={() => {
              setStore(entry.id);
              setShown(PAGE_SIZE);
            }}
          >
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: entry.color }} />
            {entry.name} <span className="text-stone-400">{counts.get(entry.id) ?? 0}</span>
          </FilterChip>
        ))}
      </div>

      <input
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setShown(PAGE_SIZE);
        }}
        placeholder={strings.stores.search}
        aria-label={strings.stores.search}
        className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
      />

      {failed.map((entry) => (
        <p key={entry.storeId} role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {strings.stores.fetchFailed(storeName(entry.storeId))}
        </p>
      ))}

      <div className="flex items-center justify-between gap-2 text-sm text-stone-500">
        <span aria-live="polite">{strings.stores.count(filtered.length)}</span>
        <span className="flex items-center gap-2">
          {newest ? strings.stores.updated(formatStamp(newest)) : strings.stores.neverFetched}
          <button
            type="button"
            onClick={() => startRefresh(() => refreshAllOffers())}
            disabled={isRefreshing}
            className="rounded-lg px-2 py-1 font-medium text-stone-600 hover:bg-stone-200 disabled:opacity-60"
          >
            {isRefreshing ? strings.stores.refreshing : strings.stores.refresh}
          </button>
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl bg-white px-5 py-6 text-sm text-stone-500 ring-1 ring-stone-200">
          {strings.stores.noOffers}
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
          {filtered.slice(0, shown).map((offer) => (
            <OfferRow key={offer.id} offer={offer} />
          ))}
        </ul>
      )}

      {filtered.length > shown && (
        <button
          type="button"
          onClick={() => setShown((value) => value + PAGE_SIZE)}
          className="w-full rounded-xl bg-white py-3 text-sm font-medium text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50"
        >
          {strings.stores.showMore(Math.min(PAGE_SIZE, filtered.length - shown))}
        </button>
      )}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition ${
        active ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-200 hover:bg-stone-100"
      }`}
    >
      {children}
    </button>
  );
}

function OfferRow({ offer }: { offer: OfferDto }) {
  const startsLater = new Date(offer.runFrom) > new Date();
  return (
    <li className="flex gap-3 px-4 py-3">
      <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-stone-100">
        {offer.imageUrl && (
          <Image
            src={offer.imageUrl}
            alt=""
            width={56}
            height={56}
            unoptimized
            loading="lazy"
            className="size-14 object-contain"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="font-medium">{offer.heading}</p>
          <p className="shrink-0 font-semibold">{formatPrice(offer.priceOre)}</p>
        </div>
        <p className="line-clamp-2 text-sm text-stone-500">
          {[offer.quantity, offer.description].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 flex items-center gap-2 text-xs text-stone-500">
          <span className="flex items-center gap-1">
            <span aria-hidden className="size-2 rounded-full" style={{ background: storeColor(offer.storeId) }} />
            {storeName(offer.storeId)}
          </span>
          <span>
            {startsLater
              ? strings.stores.validFrom(formatShortDate(offer.runFrom))
              : strings.stores.validUntil(formatShortDate(offer.runTill))}
          </span>
        </p>
      </div>
    </li>
  );
}
