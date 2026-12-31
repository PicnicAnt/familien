"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AmountTag, MaybeTag } from "@/components/amount-tag";
import { isGroceryType, itemKey, joinItem, listItemKey, splitAmount, textAddedAgain } from "@/lib/item-amount";
import type { RestockSuggestion } from "@/lib/restock";
import { recommendStores, type Recommendation } from "@/lib/store-recommendation";
import { formatKroner, offerDetail, storeName, type MatchedOffer } from "@/lib/stores";
import { StoreIcon } from "@/components/store-icon";
import { OfferStorePicker } from "./offer-store-picker";
import { cancelAiWork } from "@/lib/ai-cancel";
import {
  MAX_ITEM_LENGTH,
  MAX_WISH_LENGTH,
  newId,
  splitItemText,
  splitLink,
  type ListItemDto,
  type ListType,
  type ReservationDto,
  type SuggestionDto,
  isShopLink,
} from "@/lib/list-types";
import { strings } from "@/lib/strings";
import {
  addItems,
  applyListVoiceChange,
  autoSortItems,
  clearDoneItems,
  deleteItem,
  getListOffers,
  placeDoneItem,
  reorderItems,
  setItemDone,
  setItemLink,
  findWishLink,
  lookUpLinkPrice,
  lookUpLinkShops,
  updateItemText,
} from "../actions";
import { WishLink, useWishLinkEditor } from "@/components/wish-link";
import { ReservationTag, useReservations } from "./reservations";
import { CopyShareLink } from "./list-share-settings";
import { WishPhotoButton } from "./wish-photo-button";
import { voiceMessageSlotId, voiceSlotId } from "./list-header";
import { ListVoice } from "./list-voice";
import type { ListVoiceChange } from "@/lib/list-voice";
import { Fold } from "@/components/fold";

const POLL_INTERVAL_MS = 5000;
const MAX_SUGGESTIONS = 6;
/** Wait this long after the list changes before looking up offers again. */
const OFFER_DELAY_MS = 1200;

/**
 * Whose offers show under the items: off (null), the recommended stores ("auto", until the
 * stores are changed) or the chosen ones. A list always opens without offers.
 */
type OfferStores = string[] | "auto" | null;

/** A row of buttons under the add field: on phones its buttons (and button groups) share the full width. */
const BUTTON_ROW =
  "flex flex-wrap items-center justify-end gap-1 max-sm:[&>button]:flex-auto max-sm:[&>div]:flex max-sm:[&>div]:flex-auto max-sm:[&>div>button]:flex-auto max-sm:[&>button]:whitespace-nowrap max-sm:[&>div>button]:whitespace-nowrap max-sm:[&>button]:justify-center max-sm:[&>div>button]:justify-center max-sm:[&>button]:gap-1.5 max-sm:[&>div>button]:gap-1.5 max-sm:[&>button]:px-2.5 max-sm:[&>div>button]:px-2.5";

type Props = {
  listId: string;
  type: ListType;
  initialItems: ListItemDto[];
  initialSuggestions: SuggestionDto[];
  /** "Mangler vi?": usually bought by now, not on the list. */
  restock: RestockSuggestion[];
/** The list's share token while it is shared with a link (wish lists show "Del"). */
  shareToken?: string | null;
};

export function ListView({ listId, type, initialItems, initialSuggestions, restock, shareToken = null }: Props) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSorting, setIsSorting] = useState(false);
  /** The drag handles show only after "Sortér" is tapped. */
  const [reordering, setReordering] = useState(false);
  const [suggestions, setSuggestions] = useState(initialSuggestions);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const suggestionsId = useId();
  const [offers, setOffers] = useState<Record<string, MatchedOffer[]> | null>(null);
  const [offerStores, setOfferStores] = useState<OfferStores>(null);
  const [offersFailed, setOffersFailed] = useState(false);
  const { reservationOf, toggleButton: reservationsButton } = useReservations(items);

  // Server state must not overwrite optimistic changes that are still in flight,
  // a drag in progress, or an item being edited.
  const pendingRef = useRef(0);
  const versionRef = useRef(0);
  const draggingRef = useRef(false);
  const editingRef = useRef(false);
  const isBusy = () => draggingRef.current || editingRef.current;

  function startEditing(id: string | null) {
    editingRef.current = id !== null;
    setEditingId(id);
  }

  const keyOf = (text: string) => listItemKey(type, text);
  const openItems = items.filter((item) => !item.isDone);
  const doneItems = items.filter((item) => item.isDone);
  const matches = matchSuggestions(type, suggestions, draft, openItems);
  const timesTicked = new Map(suggestions.map((suggestion) => [suggestion.key, suggestion.daysTicked]));
  const ticksOf = (text: string) => timesTicked.get(keyOf(text)) ?? 0;
  // Shopping and inventory: what is ticked most often (★) comes first among the ticked off items,
  // and they can be moved by hand (the moved item's ★ count is adjusted to fit).
  const sortsDone = isGroceryType(type);
  const shownDone = sortsDone
    ? [...doneItems].sort((a, b) => ticksOf(b.text) - ticksOf(a.text) || a.sortOrder - b.sortOrder)
    : doneItems;
  const canReorder = openItems.length >= 2 || (sortsDone && doneItems.length >= 2);
  // Look up offers again only when the set of open item texts changes.
  const openKeys = type === "shopping" ? [...new Set(openItems.map((item) => keyOf(item.text)))].sort().join("\n") : "";

  // Offers are only looked up after "Vis tilbud".
  const offersEnabled = offerStores !== null && openKeys !== "";
  const hasOffers = offers !== null;

  useEffect(() => {
    if (!offersEnabled) return;
    let cancelled = false;
    // The first lookup starts at once; later ones wait for typing to settle.
    const timer = setTimeout(
      async () => {
        try {
          const result = await getListOffers(listId);
          if (cancelled) return;
          setOffersFailed(!result.ok);
          if (result.ok) setOffers(result.offers);
        } catch {
          if (!cancelled) setOffersFailed(true);
        }
      },
      hasOffers ? OFFER_DELAY_MS : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // hasOffers only decides the delay; it must not start a new lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listId, openKeys, offersEnabled]);

  const openItemKeys = [...new Set(openItems.map((item) => keyOf(item.text)))];
  const recommendation: Recommendation | null =
    offersEnabled && offers
      ? recommendStores(openItemKeys.map((key) => offers[key] ?? []), openItemKeys.length)
      : null;
  const shownStores = offerStores === "auto" ? (recommendation?.stores ?? []) : (offerStores ?? []);
  // With one store, its name on every tag says nothing: tags show what the offer is instead.
  const oneStore = shownStores.length === 1;

  /** The offer tags to show under an item: the chosen stores' offers. */
  function tagsFor(text: string): MatchedOffer[] | undefined {
    if (!offersEnabled || !offers) return undefined;
    return offers[keyOf(text)]?.filter((offer) => shownStores.includes(offer.storeId));
  }

  const suggestionsOpen = showSuggestions && matches.length > 0;

  const refetch = useCallback(async () => {
    const startedAt = versionRef.current;
    try {
      const response = await fetch(`/api/lists/${listId}/items`, { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (response.status === 404) {
        setError(strings.lists.listGone);
        router.replace("/lists");
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as { items: ListItemDto[] };
      if (versionRef.current === startedAt && pendingRef.current === 0 && !isBusy()) {
        setItems(data.items);
      }
    } catch {
      // Offline or server asleep: try again on the next tick.
    }
  }, [listId, router]);

  // Light polling while the page is visible, plus an immediate refresh when it comes back.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      timer = setInterval(refetch, POLL_INTERVAL_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refetch();
        start();
      } else {
        clearInterval(timer);
      }
    };
    // Right away as well: a list shown from the browser's cache may be behind.
    const first = setTimeout(refetch, 0);
    start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refetch);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refetch);
    };
  }, [refetch]);

  /** Whether the wishes' shops have the e-mærke: a second or so the first time a shop is seen. */
  const lookUpShops = useCallback(async () => {
    const fresh = await lookUpLinkShops(listId).catch(() => null);
    if (!fresh) return;
    if (pendingRef.current === 0 && !isBusy()) setItems(fresh);
    else await refetch();
  }, [listId, refetch]);

  // Once when the list opens: for links whose shop isn't looked up yet, or was long ago.
  const shopsChecked = useRef(false);
  useEffect(() => {
    if (shopsChecked.current || type !== "wishlist") return;
    shopsChecked.current = true;
    if (initialItems.some((item) => !item.isDone && item.link && isShopLink(item.link))) {
      void lookUpShops();
    }
  }, [type, initialItems, lookUpShops]);

  /** Applies a change locally right away, then saves it and takes the server's version. */
  async function mutate(
    optimistic: (current: ListItemDto[]) => ListItemDto[],
    save: () => Promise<ListItemDto[]>,
  ) {
    setError(null);
    setItems(optimistic);
    versionRef.current++;
    pendingRef.current++;
    try {
      const fresh = await save();
      pendingRef.current--;
      if (pendingRef.current === 0 && !isBusy()) setItems(fresh);
    } catch {
      pendingRef.current--;
      setError(strings.lists.syncError);
      await refetch();
    }
  }

  function add(texts: string[]) {
    if (texts.length === 0) return;
    // A link in a wish ("Lego https://…") becomes its link.
    const newItems = texts.map((text) => ({ id: newId(), ...(type === "wishlist" ? splitLink(text) : { text, link: null }) }));
    const emojiOf = (text: string) =>
      suggestions.find((suggestion) => suggestion.key === keyOf(text))?.emoji ?? null;
    void mutate(
      (current) => {
        const known = byKey(type, current);
        let next = Math.max(-1, ...current.map((item) => item.sortOrder)) + 1;
        let result = [...current];
        for (const item of newItems) {
          const match = known.get(keyOf(item.text));
          if (match) {
            const again = { text: textAddedAgain(type, match, item.text), isDone: false, sortOrder: match.isDone ? next++ : match.sortOrder };
            result = result.map((existing) => (existing.id === match.id ? { ...existing, ...again } : existing));
          } else {
            result.push({ ...item, emoji: emojiOf(item.text), isDone: false, sortOrder: next++, linkCertified: null, linkRating: null, linkReviews: null, linkPriceOre: null, linkPriceSource: null, reservation: null, time: null, note: null, parentId: null, responsible: [], onShoppingList: false });
          }
        }
        return sortItems(result);
      },
      () => addItems(listId, newItems),
    ).then(() => {
      if (newItems.some((item) => item.link)) void lookUpShops();
      for (const item of newItems) if (item.link) void lookUpPrice(item.id, item.link);
    });
  }

  /** "Ret med tale": the planned change shows at once; the server's list replaces it (or rolls it back). */
  function applyVoice(change: ListVoiceChange) {
    const added = change.add.map((text) => ({ id: newId(), text }));
    const emojiOf = (text: string) =>
      suggestions.find((suggestion) => suggestion.key === keyOf(text))?.emoji ?? null;
    void mutate(
      (current) => {
        const removed = new Set(change.remove);
        const done = new Set(change.done);
        const undone = new Set(change.undone);
        const renamed = new Map(change.rename.map((entry) => [entry.id, entry.text]));
        let next = Math.max(-1, ...current.map((item) => item.sortOrder)) + 1;
        const result = current
          .filter((item) => !removed.has(item.id))
          .map((item) => ({
            ...item,
            text: renamed.get(item.id) ?? item.text,
            isDone: done.has(item.id) ? true : undone.has(item.id) ? false : item.isDone,
            sortOrder: undone.has(item.id) ? next++ : item.sortOrder,
          }));
        const known = byKey(type, result);
        for (const item of added) {
          const match = known.get(keyOf(item.text));
          if (match) {
            match.text = textAddedAgain(type, match, item.text);
            match.isDone = false;
            continue;
          }
          result.push({ ...item, link: null, emoji: emojiOf(item.text), isDone: false, sortOrder: next++, linkCertified: null, linkRating: null, linkReviews: null, linkPriceOre: null, linkPriceSource: null, reservation: null, time: null, note: null, parentId: null, responsible: [], onShoppingList: false });
        }
        return sortItems(result);
      },
      () => applyListVoiceChange(listId, { ...change, add: added }),
    );
  }

  // The microphone sits beside Rediger in the list's header (see ListHeader's slots).
  const [voiceSlots, setVoiceSlots] = useState<{ button: Element | null; message: Element | null }>({ button: null, message: null });
  useEffect(() => {
    // The header is rendered before this, so its slots exist by now.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVoiceSlots({
      button: document.getElementById(voiceSlotId(listId)),
      message: document.getElementById(voiceMessageSlotId(listId)),
    });
  }, [listId]);
  const voice = voiceSlots.button && (
    <ListVoice listId={listId} onSave={applyVoice} buttonSlot={voiceSlots.button} messageSlot={voiceSlots.message} />
  );

  // A double button for groceries: sort by hand | sort by store (Claude), which also gives emojis
  // and puts like items together.
  const sortGroup = (
      <div role="group" aria-label={strings.lists.reorder} className="flex">
        {reorderButton("rounded-l-lg")}
        <button
          type="button"
          onClick={isSorting ? stopSort : autoSort}
          aria-busy={isSorting}
          aria-label={isSorting ? `${strings.lists.autoSorting} ${strings.ai.stopHint}` : strings.lists.autoSort}
          className={`sky-chip relative -ml-px flex items-center gap-2 rounded-r-lg px-3 py-2 text-sm font-medium ${
            isSorting ? "ai-busy" : ""
          }`}
        >
          {/* The AI stars, as on Madplan's suggest buttons. */}
          <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-4 fill-current">
            <path d="M10 2l1.8 4.7L16.5 8.5l-4.7 1.8L10 15l-1.8-4.7L3.5 8.5l4.7-1.8zM15.5 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
          </svg>
          {isSorting ? strings.lists.autoSorting : strings.lists.autoSortShort}
        </button>
      </div>
  );

  function changeDraft(value: string) {
    setDraft(value);
    setShowSuggestions(true);
    setActiveSuggestion(-1);
  }

  // A wish may be written with its link, which is then taken out of the text (splitLink).
  const maxLength = type === "wishlist" ? MAX_WISH_LENGTH : MAX_ITEM_LENGTH;

  function submitDraft() {
    add(splitItemText(draft, maxLength));
    changeDraft("");
  }

  function pickSuggestion(suggestion: SuggestionDto) {
    // An amount or "evt" typed with it ("evt 3 l mæ") goes along.
    add([isGroceryType(type) ? joinItem({ ...splitAmount(draft), name: suggestion.text }) : suggestion.text]);
    changeDraft("");
  }

  function onDraftKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!suggestionsOpen) {
      if (event.key === "ArrowDown" && matches.length > 0) setShowSuggestions(true);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // -1 means "nothing chosen": Enter then adds what was typed.
      setActiveSuggestion((index) => ((index + 1 + step + matches.length + 1) % (matches.length + 1)) - 1);
    } else if (event.key === "Enter" && activeSuggestion >= 0) {
      event.preventDefault();
      pickSuggestion(matches[activeSuggestion]);
    } else if (event.key === "Escape") {
      setShowSuggestions(false);
      setActiveSuggestion(-1);
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (/\r?\n/.test(text.trim())) {
      // Pasting several lines adds one item per line.
      event.preventDefault();
      add(splitItemText(text, maxLength));
    }
  }

  function toggle(item: ListItemDto) {
    const isDone = !item.isDone;
    if (isDone) setSuggestions((current) => rememberSuggestion(type, current, item));
    void mutate(
      (current) =>
        sortItems(
          current.map((existing) =>
            existing.id === item.id
              ? {
                  ...existing,
                  isDone,
                  sortOrder: isDone
                    ? existing.sortOrder
                    : Math.max(-1, ...current.map((i) => i.sortOrder)) + 1,
                }
              : existing,
          ),
        ),
      () => setItemDone(listId, item.id, isDone),
    );
  }

  function remove(item: ListItemDto) {
    void mutate(
      (current) => current.filter((existing) => existing.id !== item.id),
      () => deleteItem(listId, item.id),
    );
  }

  function changeLink(item: ListItemDto, link: string | null) {
    void mutate(
      (current) => current.map((existing) => (existing.id === item.id ? { ...existing, link, linkCertified: null, linkRating: null, linkReviews: null, linkPriceOre: null, linkPriceSource: null } : existing)),
      () => setItemLink(listId, item.id, link),
    ).then(() => {
      if (!link) return;
      void lookUpShops();
      void lookUpPrice(item.id, link);
    });
  }

  /** The price on a wish's link, read after it is saved (a few seconds). */
  async function lookUpPrice(itemId: string, link: string) {
    const fresh = await lookUpLinkPrice(listId, itemId, link).catch(() => null);
    if (!fresh) return;
    if (pendingRef.current === 0 && !isBusy()) setItems(fresh);
    else await refetch();
  }

  /** "Find side": the server picks a shop and returns the list with the new link. */
  async function findLink(item: ListItemDto, token: string): Promise<"ok" | "vague" | "none" | "error" | "stopped"> {
    const result = await findWishLink(listId, item.id, token);
    if (!result.ok) return result.reason;
    if (pendingRef.current === 0 && !isBusy()) setItems(result.items);
    else await refetch();
    return result.vague ? "vague" : "ok";
  }

  function rename(item: ListItemDto, text: string) {
    startEditing(null);
    const value = text.trim();
    if (!value || value === item.text) return;
    void mutate(
      (current) =>
        current.map((existing) => (existing.id === item.id ? { ...existing, text: value } : existing)),
      () => updateItemText(listId, item.id, value),
    );
  }

  /** Asks the server to order open items by store section (uses Claude for unknown items). */
  /** The running sort's token: tapping the busy button drops it (and the server doesn't save). */
  const sortToken = useRef<string | null>(null);

  function stopSort() {
    if (sortToken.current) cancelAiWork(sortToken.current);
    sortToken.current = null;
    setIsSorting(false);
  }

  async function autoSort() {
    setError(null);
    setIsSorting(true);
    const token = crypto.randomUUID();
    sortToken.current = token;
    versionRef.current++;
    pendingRef.current++;
    try {
      const result = await autoSortItems(listId, token);
      pendingRef.current--;
      if (sortToken.current !== token) return;
      if (!result.ok) {
        setError(strings.lists.autoSortError);
      } else if (pendingRef.current === 0 && !isBusy()) {
        setItems(result.items);
      }
    } catch {
      pendingRef.current--;
      if (sortToken.current === token) setError(strings.lists.autoSortError);
    } finally {
      if (sortToken.current === token) {
        sortToken.current = null;
        setIsSorting(false);
      }
    }
  }

  function clearDone() {
    void mutate(
      (current) => current.filter((item) => !item.isDone),
      () => clearDoneItems(listId),
    );
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const textOf = (id: UniqueIdentifier) =>
    items.find((item) => item.id === id)?.text ?? "";
  const positionOf = (id: UniqueIdentifier) =>
    openItems.findIndex((item) => item.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => strings.lists.dragStart(textOf(active.id)),
    onDragOver: ({ active, over }) =>
      over ? strings.lists.dragOver(textOf(active.id), positionOf(over.id)) : undefined,
    onDragEnd: ({ active, over }) =>
      over ? strings.lists.dragEnd(textOf(active.id), positionOf(over.id)) : undefined,
    onDragCancel: ({ active }) => strings.lists.dragCancel(textOf(active.id)),
  };

  function onDragEnd(event: DragEndEvent) {
    draggingRef.current = false;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = openItems.findIndex((item) => item.id === active.id);
    const to = openItems.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;

    const reordered = arrayMove(openItems, from, to).map((item, index) => ({
      ...item,
      sortOrder: index,
    }));
    void mutate(
      (current) => [...reordered, ...current.filter((item) => item.isDone)],
      () => reorderItems(listId, reordered.map((item) => item.id)),
    );
  }

  /**
   * A ticked item dropped somewhere else: it gets a ★ count between its new neighbours' (as close to
   * its own as fits), and the ticked items keep the order they were dropped in among equal counts.
   */
  function onDoneDragEnd(event: DragEndEvent) {
    draggingRef.current = false;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = shownDone.findIndex((item) => item.id === active.id);
    const to = shownDone.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    const moved = arrayMove(shownDone, from, to);
    const item = moved[to];
    const above = moved[to - 1];
    const below = moved[to + 1];
    const highest = above ? ticksOf(above.text) : Infinity;
    const lowest = Math.max(1, below ? ticksOf(below.text) : 1);
    const days = Math.min(highest, Math.max(lowest, ticksOf(item.text)));
    const key = keyOf(item.text);
    setSuggestions((current) =>
      current.map((suggestion) => (suggestion.key === key ? { ...suggestion, daysTicked: days } : suggestion)),
    );
    const order = new Map(moved.map((done, index) => [done.id, index]));
    void mutate(
      (current) => current.map((done) => (order.has(done.id) ? { ...done, sortOrder: order.get(done.id)! } : done)),
      () => placeDoneItem(listId, moved.map((done) => done.id), item.text, days),
    );
  }

  /** "Sortér": shows the drag handles; "Færdig" hides them again. */
  function reorderButton(rounding: string) {
    const on = reordering && canReorder;
    return (
      <button
        type="button"
        onClick={() => setReordering((value) => !value)}
        aria-pressed={on}
        className={`flex items-center gap-2 px-3 py-2 text-sm font-medium ${rounding} ${
          on ? "border border-lilac bg-lilac text-night" : "sky-chip"
        }`}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
          {on ? <path d="m4.5 10.5 3.5 3.5 7.5-8" /> : <path d="M6 4v12M3 13l3 3 3-3M14 16V4M11 7l3-3 3 3" />}
        </svg>
        {on ? strings.lists.reorderDone : strings.lists.reorder}
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <form
        className="relative flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitDraft();
        }}
      >
        <input
          value={draft}
          onChange={(event) => changeDraft(event.target.value)}
          onKeyDown={onDraftKeyDown}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setShowSuggestions(false)}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestionsOpen}
          aria-controls={suggestionsId}
          aria-activedescendant={
            suggestionsOpen && activeSuggestion >= 0
              ? `${suggestionsId}-${activeSuggestion}`
              : undefined
          }
          onPaste={onPaste}
          maxLength={maxLength}
          placeholder={strings.lists.addPlaceholder[type]}
          enterKeyHint="done"
          autoComplete="off"
          aria-label={strings.lists.addPlaceholder[type]}
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white py-3 pr-28 pl-4 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
        />
        {/* Sits inside the field, at its right end. */}
        <button
          type="submit"
          disabled={!draft.trim()}
          className="absolute top-1.5 right-1.5 flex h-[calc(100%-0.75rem)] items-center gap-1.5 rounded-lg bg-lilac px-3 text-sm font-semibold text-night hover:bg-lilac/90 disabled:opacity-40"
        >
          <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[2.5]">
            <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>
          {strings.lists.addButton}
        </button>

        <ul
          id={suggestionsId}
          role="listbox"
          aria-label={strings.lists.suggestions}
          hidden={!suggestionsOpen}
          className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-stone-200"
        >
          {suggestionsOpen &&
            matches.map((suggestion, index) => (
              <li
                key={suggestion.key}
                id={`${suggestionsId}-${index}`}
                role="option"
                aria-selected={index === activeSuggestion}
                aria-label={strings.lists.addSuggestion(suggestion.text)}
                // Keep focus in the input, so the keyboard stays open on phones.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pickSuggestion(suggestion)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 ${
                  index === activeSuggestion ? "bg-stone-100" : "hover:bg-stone-50"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">
                  {suggestion.text}
                  {suggestion.emoji && (
                    <span aria-hidden className="ml-2">
                      {suggestion.emoji}
                    </span>
                  )}
                </span>
                <span aria-hidden className="text-lg leading-none text-stone-400">+</span>
              </li>
            ))}
        </ul>
        <p className="sr-only" aria-live="polite">
          {suggestionsOpen ? strings.lists.suggestionCount(matches.length) : ""}
        </p>
      </form>

      {voice}
      {/* Each list's row of buttons: on phones they share the full width (made for Pixel 10, 412 px). */}
      {type === "shopping" && (
        <div className={BUTTON_ROW}>
          {openItems.length === 0 ? null : offerStores === null ? (
            <button
              type="button"
              onClick={() => setOfferStores("auto")}
              className="sky-chip flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium"
            >
              {/* Rainbow (AI) only the first time: then Claude matches the offers; after that they are known. */}
              <svg
                aria-hidden
                viewBox="0 0 20 20"
                className={`size-4 fill-none stroke-current stroke-2 ${hasOffers ? "" : "ai-icon"}`}
              >
                <path d="M10.5 3H16a1 1 0 0 1 1 1v5.5l-7.5 7.5L3 10.5 10.5 3Z" />
                <circle cx="13.5" cy="6.5" r="1" />
              </svg>
              {strings.lists.showOffers}
            </button>
          ) : (
            <OfferStorePicker
              chosen={shownStores}
              recommendation={recommendation}
              failed={offersFailed}
              onChange={setOfferStores}
              // Stopping the lookup turns offers off again.
              onStop={() => setOfferStores(null)}
            />
          )}
          {canReorder && sortGroup}
        </div>
      )}

      {type === "todo" && openItems.length >= 2 && <div className={BUTTON_ROW}>{reorderButton("rounded-lg")}</div>}

      {type === "inventory" && (
        <div className={BUTTON_ROW}>
          <WishPhotoButton
            listId={listId}
            type="inventory"
            onAdded={(fresh) => {
              if (pendingRef.current === 0 && !isBusy()) setItems(fresh);
              else void refetch();
            }}
          />
          {canReorder && sortGroup}
        </div>
      )}

      {type === "wishlist" && (
        <div className={BUTTON_ROW}>
          <WishPhotoButton
            listId={listId}
            type="wishlist"
            onAdded={(fresh) => {
              if (pendingRef.current === 0 && !isBusy()) setItems(fresh);
              else void refetch();
            }}
          />
          {shareToken && <CopyShareLink token={shareToken} />}
          {items.length > 0 && reservationsButton}
          {openItems.length >= 2 && reorderButton("rounded-lg")}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </p>
      )}

      <div className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {openItems.length === 0 ? (
          <p className="px-5 py-6 text-sm text-stone-500">{strings.lists.emptyOpen[type]}</p>
        ) : (
          <DndContext
            // A fixed id keeps server and client markup identical (avoids a hydration mismatch).
            id={`list-${listId}`}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: strings.lists.dragInstructions },
            }}
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragStart={() => {
              draggingRef.current = true;
            }}
            onDragCancel={() => {
              draggingRef.current = false;
            }}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={openItems} strategy={verticalListSortingStrategy}>
              <ul className="divide-y divide-stone-100">
                {openItems.map((item) => (
                  <SortableRow key={item.id} id={item.id} label={strings.lists.moveItem(item.text)}>
                    {(handle) => (
                      <ItemRow
                        showAmount={isGroceryType(type)}
                        item={item}
                        offers={tagsFor(item.text)}
                        reservation={reservationOf(item)}
                        oneStore={oneStore}
                        // Without "Sortér" on, a small gap stands where the handle goes.
                        handle={reordering ? handle : type === "wishlist" ? <></> : <span aria-hidden className="w-2 shrink-0" />}
                        isEditing={editingId === item.id}
                        onToggle={() => toggle(item)}
                        onDelete={() => remove(item)}
                        noCheckbox={type === "wishlist"}
                        onStartEdit={() => startEditing(item.id)}
                        onSaveEdit={(text) => rename(item, text)}
                        onSaveLink={type === "wishlist" ? (link) => changeLink(item, link) : undefined}
                        onFindLink={type === "wishlist" ? (token) => findLink(item, token) : undefined}
                        onCancelEdit={() => startEditing(null)}
                      />
                    )}
                  </SortableRow>
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <RestockChips restock={restock} openItems={openItems} onAdd={(text) => add([text])} />

      {doneItems.length > 0 && (
        <section className="rounded-2xl bg-white/60 ring-1 ring-stone-200">
          <div className="flex items-center justify-between gap-2 px-5 py-3">
            <button
              type="button"
              onClick={() => setShowDone((value) => !value)}
              aria-expanded={showDone}
              className="flex items-center gap-2 text-sm font-medium text-stone-600"
            >
              <span aria-hidden className={`transition ${showDone ? "rotate-90" : ""}`}>
                ›
              </span>
              {strings.lists.doneSection(doneItems.length)}
            </button>
            <button
              type="button"
              onClick={clearDone}
              className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            >
              {strings.lists.clearDone}
            </button>
          </div>
          <Fold open={showDone}>
            {sortsDone ? (
              <DndContext
                id={`done-${listId}`}
                accessibility={{ screenReaderInstructions: { draggable: strings.lists.dragInstructions } }}
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                onDragStart={() => {
                  draggingRef.current = true;
                }}
                onDragCancel={() => {
                  draggingRef.current = false;
                }}
                onDragEnd={onDoneDragEnd}
              >
                <SortableContext items={shownDone} strategy={verticalListSortingStrategy}>
                  <ul className="divide-y divide-stone-100 border-t border-stone-100">
                    {shownDone.map((item) => (
                      <SortableRow key={item.id} id={item.id} label={strings.lists.moveItem(item.text)}>
                        {(handle) => (
                          <ItemRow
                            showAmount={isGroceryType(type)}
                            item={item}
                            timesTicked={ticksOf(item.text)}
                            // As the open items: the handle with "Sortér" on, else a small gap, so the checkboxes line up.
                            handle={reordering ? handle : <span aria-hidden className="w-2 shrink-0" />}
                            reservation={reservationOf(item)}
                            isEditing={false}
                            onToggle={() => toggle(item)}
                            onDelete={() => remove(item)}
                          />
                        )}
                      </SortableRow>
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            ) : (
              <ul className="divide-y divide-stone-100 border-t border-stone-100">
                {shownDone.map((item) => (
                  <li key={item.id}>
                    <ItemRow
                      showAmount={isGroceryType(type)}
                      item={item}
                      // Wishes are not bought again, so no count.
                      timesTicked={type === "wishlist" ? 0 : ticksOf(item.text)}
                      // The same narrow spacer as the open items, so the checkboxes line up; wishes: none, so the put-back arrow lines up with the search button.
                      handle={type === "wishlist" ? <></> : <span aria-hidden className="w-2 shrink-0" />}
                      reservation={reservationOf(item)}
                      isEditing={false}
                      onToggle={() => toggle(item)}
                      onDelete={() => remove(item)}
                      noCheckbox={type === "wishlist"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        </section>
      )}
    </div>
  );
}

/**
 * Earlier items that match what is being typed and are not already on the list:
 * texts starting with it first, then texts with a word starting with it; most used first.
 */
function matchSuggestions(
  type: ListType,
  suggestions: SuggestionDto[],
  draft: string,
  openItems: ListItemDto[],
): SuggestionDto[] {
  const query = listItemKey(type, draft);
  if (!query) return [];
  const onList = new Set(openItems.map((item) => listItemKey(type, item.text)));
  const available = suggestions.filter((suggestion) => !onList.has(suggestion.key));
  const starts = available.filter((suggestion) => suggestion.key.startsWith(query));
  const words = available.filter(
    (suggestion) => !suggestion.key.startsWith(query) && suggestion.key.includes(` ${query}`),
  );
  return [...starts, ...words].slice(0, MAX_SUGGESTIONS);
}

/** Local copy of what the server records when an item is ticked off. */
function rememberSuggestion(type: ListType, current: SuggestionDto[], item: ListItemDto): SuggestionDto[] {
  const key = listItemKey(type, item.text);
  const existing = current.find((suggestion) => suggestion.key === key);
  const updated: SuggestionDto = {
    key,
    text: isGroceryType(type) ? splitAmount(item.text).name : item.text.trim(),
    emoji: item.emoji ?? existing?.emoji ?? null,
    timesCompleted: (existing?.timesCompleted ?? 0) + 1,
    // Days, not ticks: a second tick on the same day doesn't count.
    daysTicked: (existing?.daysTicked ?? 0) + (existing?.tickedToday ? 0 : 1),
    tickedToday: true,
  };
  return [...current.filter((suggestion) => suggestion.key !== key), updated].sort(
    (a, b) => b.timesCompleted - a.timesCompleted,
  );
}

/** The items by what they are known by; an open one goes before a ticked one. */
function byKey(type: ListType, items: ListItemDto[]): Map<string, ListItemDto> {
  return new Map([...items].sort((a, b) => Number(b.isDone) - Number(a.isDone)).map((item) => [listItemKey(type, item.text), item]));
}

function sortItems(items: ListItemDto[]): ListItemDto[] {
  const open = items.filter((item) => !item.isDone).sort((a, b) => a.sortOrder - b.sortOrder);
  const done = items.filter((item) => item.isDone);
  return [...open, ...done];
}

/** A sortable row. Only its drag handle starts a drag, so the list still scrolls on phones. */
function SortableRow({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={label}
      className="flex size-10 shrink-0 cursor-grab touch-none items-center justify-center text-stone-300 hover:text-stone-500 active:cursor-grabbing"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-current">
        <circle cx="7" cy="5" r="1.5" />
        <circle cx="13" cy="5" r="1.5" />
        <circle cx="7" cy="10" r="1.5" />
        <circle cx="13" cy="10" r="1.5" />
        <circle cx="7" cy="15" r="1.5" />
        <circle cx="13" cy="15" r="1.5" />
      </svg>
    </button>
  );

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "relative z-10 rounded-xl bg-white shadow-lg" : undefined}
    >
      {children(handle)}
    </li>
  );
}

function ItemRow({
  item,
  offers,
  reservation,
  oneStore = false,
  timesTicked = 0,
  handle,
  isEditing,
  onToggle,
  showAmount,
  noCheckbox = false,
  onDelete,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onSaveLink,
  onFindLink,
}: {
  item: ListItemDto;
  offers?: MatchedOffer[];
  /** Who reserved this wish, while "Vis reservationer" is on. */
  reservation?: ReservationDto;
  /** Only one store is shown: tags leave out the store and say what the offer is. */
  oneStore?: boolean;
  /** On how many days this item has been ticked off, shown on ticked-off rows in the left slot. */
  timesTicked?: number;
  handle?: ReactNode;
  isEditing: boolean;
  onToggle: () => void;
  /**
   * Wish lists: no checkbox. The cross moves an open wish to the ticked ones; there a
   * "put back" arrow undoes it and the cross deletes.
   */
  noCheckbox?: boolean;
  /** Shopping and inventory: the amount in the text ("Mælk 3l") is shown by itself. */
  showAmount: boolean;
  onDelete: () => void;
  onStartEdit?: () => void;
  onSaveEdit?: (text: string) => void;
  onCancelEdit?: () => void;
  /** Wish lists: the wish's link can be changed. */
  onSaveLink?: (link: string | null) => void;
  onFindLink?: (token: string) => Promise<"ok" | "vague" | "none" | "error" | "stopped">;
}) {
  const { name, amount, maybe } = showAmount ? splitAmount(item.text) : { name: item.text, amount: null, maybe: false };
  const wish = useWishLinkEditor({
    link: item.link,
    certified: item.linkCertified,
    rating: item.linkRating,
    reviews: item.linkReviews,
    priceOre: item.linkPriceOre,
    priceSource: item.linkPriceSource,
    itemText: item.text,
    onSave: onSaveLink,
    onFind: onFindLink,
  });
  return (
    // Wishes: the icons line up with the wish's first line (the link has a line of its own).
    <div className={`flex min-h-12 gap-1 pr-2 pl-1 ${noCheckbox ? "items-start py-1" : "items-center"}`}>
      {handle}

      {noCheckbox ? (
        item.isDone && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={strings.lists.putBack(item.text)}
            title={strings.lists.putBackShort}
            className="flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 4 3.5 7.5 7 11M3.5 7.5H12a4.5 4.5 0 0 1 0 9H9" />
            </svg>
          </button>
        )
      ) : (
      <button
        type="button"
        role="checkbox"
        aria-checked={item.isDone}
        aria-label={item.isDone ? strings.lists.markOpen(item.text) : strings.lists.markDone(item.text)}
        onClick={onToggle}
        className="flex size-10 shrink-0 items-center justify-center"
      >
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 transition ${
            item.isDone ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300"
          }`}
        >
          {item.isDone && (
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[3]">
              <path d="M5 10.5l3.5 3.5L15 7" />
            </svg>
          )}
        </span>
      </button>
      )}

      {/* Ticked items: how many days it has been ticked, right of the checkbox so the checkboxes line up with the open items'. */}
      {item.isDone && !noCheckbox &&
        (timesTicked > 0 ? (
          <span
            title={strings.lists.timesTicked(timesTicked)}
            className="flex size-10 shrink-0 items-center justify-center gap-0.5 text-xs text-stone-400 tabular-nums opacity-70"
          >
            <span aria-hidden>★</span>
            <span aria-hidden>{timesTicked}</span>
            <span className="sr-only">{strings.lists.timesTicked(timesTicked)}</span>
          </span>
        ) : (
          <span className="size-10 shrink-0" />
        ))}

      {/* Wish lists: find a shop left of the text, the link button right of it. */}
      {wish.findButton}

      {isEditing ? (
        <input
          autoFocus
          defaultValue={item.text}
          maxLength={MAX_ITEM_LENGTH}
          enterKeyHint="done"
          aria-label={strings.lists.editItem(item.text)}
          onBlur={(event) => onSaveEdit?.(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") onCancelEdit?.();
          }}
          className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1.5 text-base outline-none focus:border-stone-500"
        />
      ) : (
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onStartEdit}
            disabled={!onStartEdit}
            aria-label={onStartEdit ? strings.lists.editItem(item.text) : undefined}
            className={`flex w-full items-center gap-2 py-2 text-left ${item.isDone ? "text-stone-400" : ""}`}
          >
            <span className={`min-w-0 flex-1 break-words ${item.isDone ? "line-through" : ""}`}>
              {name}
              {item.emoji && (
                <span aria-hidden className="ml-2">
                  {item.emoji}
                </span>
              )}
            </span>
            {maybe && <MaybeTag />}
            {amount && <AmountTag amount={amount} />}
          </button>
          {reservation && <ReservationTag reservation={reservation} />}
          {wish.body ?? (
            item.link && (
              <div className="-mt-1 pb-2">
                <WishLink
                  link={item.link}
                  certified={item.linkCertified}
                  rating={item.linkRating}
                  reviews={item.linkReviews}
                  priceOre={item.linkPriceOre}
                  priceSource={item.linkPriceSource}
                />
              </div>
            )
          )}
          {!item.isDone && offers && offers.length > 0 && (
            <OfferTags offers={offers} itemText={item.text} oneStore={oneStore} />
          )}
        </div>
      )}

      {wish.linkButton}

      <button
        type="button"
        onClick={noCheckbox && !item.isDone ? onToggle : onDelete}
        aria-label={noCheckbox && !item.isDone ? strings.lists.markDone(item.text) : strings.lists.deleteItem(item.text)}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-300 hover:bg-stone-100 hover:text-red-600"
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
    </div>
  );
}

/** Small store/price tags under an item; tapping them shows which offer it is. */
function OfferTags({
  offers,
  itemText,
  oneStore,
}: {
  offers: MatchedOffer[];
  itemText: string;
  oneStore: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Size and grade (e.g. "400g 8-12%") only matter when the offers differ in them.
  const details = offers.map((offer) => offerDetail(offer, itemText));
  const showDetails = new Set(details).size > 1;
  return (
    <div className="-mt-1 pb-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={strings.lists.onOffer(offers.length)}
        className="flex max-w-full flex-wrap gap-1 text-left"
      >
        {offers.map((offer, index) => (
          <span
            key={offer.id}
            className="flex max-w-full items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200"
          >
            <StoreIcon storeId={offer.storeId} size={20} className="-my-0.5 -ml-2 rounded-full" />
            {oneStore ? (
              // "14 kr - ØGO gulerødder 800g"
              <span className="min-w-0 truncate">
                {formatKroner(offer.priceOre)}
                <span className="font-normal text-amber-800">
                  {" "}
                  - {[offer.heading, details[index]].filter(Boolean).join(" ")}
                </span>
              </span>
            ) : (
              <>
                {storeName(offer.storeId)} {formatKroner(offer.priceOre)}
                {showDetails && details[index] && (
                  <span className="font-normal text-amber-800"> ({details[index]})</span>
                )}
              </>
            )}
          </span>
        ))}
      </button>
      <Fold open={open}>
        <ul className="mt-1.5 space-y-1 text-xs text-stone-600">
          {offers.map((offer) => (
            <li key={offer.id}>
              {strings.lists.offerTag(
                storeName(offer.storeId),
                formatKroner(offer.priceOre),
                [offer.heading, offer.quantity].filter(Boolean).join(", "),
              )}
            </li>
          ))}
        </ul>
      </Fold>
    </div>
  );
}

/** "Mangler vi?": things bought regularly that are due again. A tap puts one on the list. */
function RestockChips({
  restock,
  openItems,
  onAdd,
}: {
  restock: RestockSuggestion[];
  openItems: { text: string }[];
  onAdd: (text: string) => void;
}) {
  const onList = new Set(openItems.map((item) => itemKey(item.text)));
  const shown = restock.filter((item) => !onList.has(item.key));
  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="restock-title" className="space-y-2">
      <h2 id="restock-title" className="text-sm font-semibold text-stone-600">
        {strings.lists.restockTitle}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {shown.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={() => onAdd(item.text)}
              aria-label={strings.lists.addSuggestion(item.text)}
              className="flex min-h-10 items-center gap-1.5 rounded-full bg-night/50 px-3.5 text-sm font-medium text-stone-800 ring-1 ring-[rgba(255,255,255,0.14)] backdrop-blur-md hover:bg-night/80"
            >
              <span aria-hidden className="text-mint">+</span>
              {item.text}
              {item.emoji && <span aria-hidden>{item.emoji}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
