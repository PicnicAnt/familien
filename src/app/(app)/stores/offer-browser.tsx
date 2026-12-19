"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { categoryKey } from "@/lib/grocery-sections";
import { MAX_ITEM_LENGTH } from "@/lib/list-types";
import { addDaysIso, formatShortDate, formatStamp, formatWeekday, todayIso } from "@/lib/dates";
import type { StoreStatus } from "@/lib/offers";
import type { BoughtItem } from "@/lib/lists";
import { STORES, discountPercent, formatPrice, storeName, type OfferDto } from "@/lib/stores";
import { StoreIcon } from "@/components/store-icon";
import { Select } from "@/components/select";
import { ListIcon } from "@/components/list-icons";
import { DiscountStar } from "./discount-star";
import { strings } from "@/lib/strings";
import { addOfferToShoppingList, refreshAllOffers } from "./actions";
import { updateItemText } from "../lists/actions";

const PAGE_SIZE = 60;
/** How many days ahead the date filter offers. */
const MAX_DAYS = 14;
const ALL = "all";

/** First and last day an offer runs, "YYYY-MM-DD" in Copenhagen. */
const offerDays = (offer: OfferDto) => ({ from: todayIso(new Date(offer.runFrom)), till: todayIso(new Date(offer.runTill)) });
const catalogKey = (offer: OfferDto) => `${offer.storeId}|${offer.catalogId ?? ""}`;

function dayLabel(day: string, today: string): string {
  const date = formatWeekday(`${day}T12:00:00Z`);
  if (day === today) return strings.stores.today(date);
  if (day === addDaysIso(today, 1)) return strings.stores.tomorrow(date);
  return date;
}

type Catalog = { key: string; storeId: string; label: string; from: string; till: string; count: number };

/** The tilbudsaviser the offers come from, by store and start date. */
function catalogsOf(offers: OfferDto[]): Catalog[] {
  const byKey = new Map<string, Catalog>();
  for (const offer of offers) {
    const key = catalogKey(offer);
    const { from, till } = offerDays(offer);
    const entry = byKey.get(key);
    if (entry) {
      entry.count++;
      if (from < entry.from) entry.from = from;
      if (till > entry.till) entry.till = till;
    } else {
      byKey.set(key, { key, storeId: offer.storeId, label: offer.catalogLabel ?? strings.stores.unknownCatalog, from, till, count: 1 });
    }
  }
  const order = (storeId: string) => STORES.findIndex((store) => store.id === storeId);
  return [...byKey.values()].sort((a, b) => order(a.storeId) - order(b.storeId) || a.from.localeCompare(b.from));
}

type SortOrder = "alpha" | "discount" | "often";

/**
 * How much the family buys what an offer is, from the shopping lists' history: the times
 * ticked off of every bought item whose words all appear in the offer ("smør" in "Lurpak
 * smør"). 0 when nothing matches.
 */
function boughtScore(offer: OfferDto, bought: BoughtItem[]): number {
  const haystack = categoryKey(`${offer.heading} ${offer.description}`);
  let score = 0;
  for (const item of bought) {
    const words = item.key.split(" ").filter((word) => word.length >= 3);
    if (words.length > 0 && words.every((word) => haystack.includes(word))) score += item.times;
  }
  return score;
}

const byHeading = (a: OfferDto, b: OfferDto) => a.heading.localeCompare(b.heading, "da");

export function OfferBrowser({
  offers,
  status,
  bought,
}: {
  offers: OfferDto[];
  status: StoreStatus[];
  bought: BoughtItem[];
}) {
  const [store, setStore] = useState<string | null>(null);
  const [sort, setSort] = useState<SortOrder>("often");
  const [query, setQuery] = useState("");
  const today = todayIso();
  // Today by default: those are the offers you can buy in the store now.
  const [day, setDay] = useState<string>(today);
  const [catalog, setCatalog] = useState<string>(ALL);
  const [shown, setShown] = useState(PAGE_SIZE);
  // "Hent igen": a tap while fetching stops waiting for it. The fetch itself still finishes
  // on the server; it only replaces offers with fresh ones, so nothing needs undoing.
  const [isRefreshing, setRefreshing] = useState(false);
  const refreshRun = useRef(0);
  async function refresh() {
    const run = ++refreshRun.current;
    setRefreshing(true);
    try {
      await refreshAllOffers();
    } finally {
      if (refreshRun.current === run) setRefreshing(false);
    }
  }
  function stopRefresh() {
    refreshRun.current++;
    setRefreshing(false);
  }

  const days = useMemo(() => {
    const last = offers.reduce((max, offer) => {
      const { till } = offerDays(offer);
      return till > max ? till : max;
    }, today);
    const result: string[] = [];
    for (let entry = today; entry <= last && result.length < MAX_DAYS; entry = addDaysIso(entry, 1)) result.push(entry);
    return result;
  }, [offers, today]);

  const catalogs = useMemo(
    () => catalogsOf(offers).filter((entry) => !store || entry.storeId === store),
    [offers, store],
  );

  /** Offers matching the date and tilbudsavis choice (not the store or search). */
  const inPeriod = useMemo(
    () =>
      offers.filter((offer) => {
        if (catalog !== ALL && catalogKey(offer) !== catalog) return false;
        if (day === ALL) return true;
        const { from, till } = offerDays(offer);
        return from <= day && till >= day;
      }),
    [offers, day, catalog],
  );

  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const offer of inPeriod) result.set(offer.storeId, (result.get(offer.storeId) ?? 0) + 1);
    return result;
  }, [inPeriod]);

  const filtered = useMemo(() => {
    const words = categoryKey(query).split(" ").filter(Boolean);
    return inPeriod.filter((offer) => {
      if (store && offer.storeId !== store) return false;
      if (words.length === 0) return true;
      const haystack = categoryKey(`${offer.heading} ${offer.description}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [inPeriod, store, query]);

  const scores = useMemo(() => new Map(offers.map((offer) => [offer.id, boughtScore(offer, bought)])), [offers, bought]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    if (sort === "alpha") return list.sort(byHeading);
    if (sort === "discount") {
      // Unknown discounts last.
      return list.sort((a, b) => (discountPercent(b) ?? -1) - (discountPercent(a) ?? -1) || byHeading(a, b));
    }
    return list.sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || byHeading(a, b));
  }, [filtered, sort, scores]);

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
          {strings.stores.all} <span className="text-stone-400">{inPeriod.length}</span>
        </FilterChip>
        {STORES.map((entry) => (
          <FilterChip
            key={entry.id}
            active={store === entry.id}
            onClick={() => {
              setStore(entry.id);
              // A tilbudsavis from another store would show nothing.
              if (catalog !== ALL && !catalog.startsWith(`${entry.id}|`)) setCatalog(ALL);
              setShown(PAGE_SIZE);
            }}
          >
            <StoreIcon storeId={entry.id} size={32} className="-my-1.5 -ml-3 rounded-full" />
            {entry.name} <span className="text-stone-400">{counts.get(entry.id) ?? 0}</span>
          </FilterChip>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0 space-y-1">
          <span id="offers-day-label" className="block text-xs font-medium text-stone-800">{strings.stores.dateFilter}</span>
          <Select
            value={day}
            onChange={(value) => {
              setDay(value);
              // A tilbudsavis outside that day would show nothing.
              if (value !== ALL) setCatalog(ALL);
              setShown(PAGE_SIZE);
            }}
            aria-labelledby="offers-day-label"
            options={[
              { value: ALL, label: strings.stores.allDates, icon: <ListIcon icon={"calendar"} size={18} /> },
              ...days.map((entry) => ({
                value: entry,
                label: dayLabel(entry, today),
                icon: <ListIcon icon={entry === today ? "today" : "calendar"} size={18} />,
              })),
            ]}
            className={selectClass}
          />
        </div>
        <div className="min-w-0 space-y-1">
          <span id="offers-catalog-label" className="block text-xs font-medium text-stone-800">{strings.stores.catalogFilter}</span>
          <Select
            value={catalog}
            onChange={(value) => {
              setCatalog(value);
              // A tilbudsavis has its own dates: show all of it.
              if (value !== ALL) setDay(ALL);
              setShown(PAGE_SIZE);
            }}
            aria-labelledby="offers-catalog-label"
            options={[
              { value: ALL, label: strings.stores.allCatalogs, icon: <ListIcon icon={"newspaper"} size={18} /> },
              ...catalogs.map((entry) => ({
                value: entry.key,
                label: `${store ? "" : `${storeName(entry.storeId)} · `}${entry.label}`,
                hint: `${formatShortDate(`${entry.from}T12:00:00Z`)}–${formatShortDate(`${entry.till}T12:00:00Z`)}`,
                icon: <StoreIcon storeId={entry.storeId} size={22} />,
              })),
            ]}
            className={selectClass}
          />
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShown(PAGE_SIZE);
          }}
          placeholder={strings.stores.search}
          aria-label={strings.stores.search}
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
        />
        <Select<SortOrder>
          value={sort}
          onChange={(value) => {
            setSort(value);
            setShown(PAGE_SIZE);
          }}
          aria-label={strings.stores.sortLabel}
          options={[
            { value: "often", label: strings.stores.sortOften, icon: <ListIcon icon={"repeat"} size={18} /> },
            { value: "discount", label: strings.stores.sortDiscount, icon: <ListIcon icon={"tag"} size={18} /> },
            { value: "alpha", label: strings.stores.sortAlpha, icon: <ListIcon icon={"az"} size={18} /> },
          ]}
          className={selectClass.replace("w-full", "w-auto shrink-0")}
        />
      </div>

      {failed.map((entry) => (
        <p key={entry.storeId} role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {strings.stores.fetchFailed(storeName(entry.storeId))}
        </p>
      ))}

      <div className="flex items-center justify-between gap-2 text-sm text-stone-800">
        <span aria-live="polite">{strings.stores.count(filtered.length)}</span>
        <span className="flex items-center gap-2">
          {newest ? strings.stores.updated(formatStamp(newest)) : strings.stores.neverFetched}
          <button
            type="button"
            onClick={() => (isRefreshing ? stopRefresh() : void refresh())}
            aria-label={isRefreshing ? `${strings.stores.refreshing} ${strings.ai.stopHint}` : undefined}
            className={`sky-chip relative flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium disabled:opacity-60 ${
              isRefreshing ? "ai-busy" : ""
            }`}
          >
            {/* Rainbow: fetching also has Claude estimate normal prices. */}
            <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-4 fill-none stroke-current stroke-2">
              <path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {isRefreshing ? strings.stores.refreshing : strings.stores.refresh}
          </button>
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl bg-white px-5 py-6 text-sm text-stone-500 ring-1 ring-stone-200">
          {strings.stores.noOffers}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sorted.slice(0, shown).map((offer) => (
            <OfferCard key={offer.id} offer={offer} showStore={store === null} />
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

const selectClass =
  "w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200";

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

/**
 * "+" puts the offer on the list at once; then its text can be changed ("editing", "saving").
 * "editFailed": the item is on the list, but the new text was not saved.
 */
type AddState = "idle" | "adding" | "added" | "editing" | "saving" | "failed" | "editFailed" | "noList";

/** `showStore`: mark the image with the store's icon (when offers from several stores show). */
function OfferCard({ offer, showStore }: { offer: OfferDto; showStore: boolean }) {
  const startsLater = new Date(offer.runFrom) > new Date();
  const discount = discountPercent(offer);
  const [state, setState] = useState<AddState>("idle");
  const [text, setText] = useState(offer.heading);
  const inputRef = useRef<HTMLInputElement>(null);

  // Shown as added at once; where it was put comes when saved (and is waited for to edit it).
  const [placed, setPlaced] = useState<{ text: string } | null>(null);
  const where = useRef<Promise<{ listId: string; itemId: string } | null> | null>(null);

  async function add() {
    setText(offer.heading);
    setPlaced({ text: offer.heading });
    setState("added");
    const saving = addOfferToShoppingList(offer.heading);
    where.current = saving.catch(() => null);
    try {
      if (!(await saving)) {
        setPlaced(null);
        setState("noList");
      }
    } catch {
      // Not saved after all: back to the + button, with a message.
      setPlaced(null);
      setState("failed");
    }
  }

  async function saveText() {
    const value = text.trim();
    if (!placed || !value) return;
    if (value === placed.text) return setState("added");
    // The new text shows at once; back to the old one if it can't be saved.
    const before = placed.text;
    setPlaced({ text: value });
    setState("added");
    try {
      const item = await where.current;
      if (!item) throw new Error("Not on the list");
      await updateItemText(item.listId, item.itemId, value);
    } catch {
      setPlaced({ text: before });
      setText(before);
      setState("editFailed");
    }
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <div className="relative aspect-square bg-[#fff] p-2">
        {offer.imageUrl && (
          <Image
            src={offer.imageUrl}
            alt=""
            fill
            sizes="(min-width: 640px) 240px, 50vw"
            unoptimized
            loading="lazy"
            className="object-contain p-2"
          />
        )}
        {showStore && (
          <span className="absolute top-2 left-2 rounded-full shadow-md">
            <StoreIcon storeId={offer.storeId} size={40} />
          </span>
        )}
        {/* The price is what you look for first: a big yellow tag, like the papers' own. */}
        <span className="absolute bottom-1.5 left-1.5 rounded-xl bg-yellow-300 px-2.5 py-1 text-xl leading-none font-extrabold tracking-tight text-stone-950 tabular-nums shadow-md ring-1 ring-black/10">
          {formatPrice(offer.priceOre)}
        </span>
        {discount !== null && (
          <span className="absolute top-1 right-1">
            <DiscountStar
              percent={discount}
              estimated={offer.beforeEstimated}
              label={strings.stores.discountLabel(discount, formatPrice(offer.beforeOre ?? 0), offer.beforeEstimated)}
            />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 border-t border-stone-100 px-3 pt-2 pb-3">
        <p className="line-clamp-2 text-sm font-medium leading-snug">{offer.heading}</p>
        {(offer.quantity || offer.description) && (
          <p className="line-clamp-2 text-xs text-stone-500">
            {[offer.quantity, offer.description].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <p className="min-w-0 text-xs text-stone-500">
            {/* The image shows the store's icon; the name is for screen readers. */}
            <span className="sr-only">{storeName(offer.storeId)}</span>
            <span className="block">
              {startsLater
                ? strings.stores.validFrom(formatShortDate(offer.runFrom))
                : strings.stores.validUntil(formatShortDate(offer.runTill))}
            </span>
          </p>
          {placed ? (
            <span className="shrink-0 text-xs font-medium text-emerald-700" role="status">
              ✓ {strings.stores.added}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void add()}
              disabled={state === "adding"}
              aria-label={strings.stores.addToList(offer.heading)}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xl leading-none text-stone-700 hover:bg-stone-200 disabled:opacity-50"
            >
              <span aria-hidden>+</span>
            </button>
          )}
        </div>

        {placed && (state === "added" || state === "editFailed") && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate text-stone-500">{placed.text}</span>
            <button
              type="button"
              onClick={() => {
                setState("editing");
                // Select the text so it can be replaced by typing (e.g. a shorter name).
                requestAnimationFrame(() => inputRef.current?.select());
              }}
              aria-label={strings.stores.editTextFor(offer.heading)}
              className="shrink-0 rounded-md px-1.5 py-1 font-medium text-lilac hover:underline"
            >
              {strings.stores.editText}
            </button>
          </div>
        )}

        {(state === "editing" || state === "saving") && (
          <form
            className="mt-1 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveText();
            }}
          >
            <input
              ref={inputRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setState("added");
              }}
              maxLength={MAX_ITEM_LENGTH}
              enterKeyHint="done"
              aria-label={strings.stores.addTextLabel}
              disabled={state === "saving"}
              className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            />
            <div className="flex gap-1">
              <button
                type="submit"
                disabled={!text.trim() || state === "saving"}
                className="flex-1 rounded-lg bg-stone-900 px-2 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {strings.stores.save}
              </button>
              <button
                type="button"
                onClick={() => {
                  setText(placed?.text ?? offer.heading);
                  setState("added");
                }}
                className="rounded-lg px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100"
              >
                {strings.stores.cancel}
              </button>
            </div>
          </form>
        )}

        {(state === "failed" || state === "noList" || state === "editFailed") && (
          <p role="alert" className="text-xs text-amber-900">
            {state === "noList"
              ? strings.stores.noShoppingList
              : state === "editFailed"
                ? strings.stores.saveFailed
                : strings.stores.addFailed}
          </p>
        )}
      </div>
    </li>
  );
}
