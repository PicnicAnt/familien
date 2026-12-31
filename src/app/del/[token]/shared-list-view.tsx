"use client";

import { useState, useTransition, useOptimistic } from "react";
import { MAX_RESERVER_NAME_LENGTH, type ListType } from "@/lib/list-types";
import type { PublicItem } from "@/lib/shared-lists";
import { isGroceryType, splitAmount } from "@/lib/item-amount";
import { strings } from "@/lib/strings";
import { AmountTag, MaybeTag } from "@/components/amount-tag";
import { WishLink } from "@/components/wish-link";
import { reserveWish, undoReservation } from "./actions";
import { saveName, savedName } from "./visitor-name";

/** A shared list, read-only. On a wish list, open wishes can be reserved under a name. */
export function SharedListView({
  token,
  name,
  type,
  items,
}: {
  token: string;
  name: string;
  type: ListType;
  items: PublicItem[];
}) {
  const isWishlist = type === "wishlist";
  // A reservation (or undoing one) shows at once; if it can't be saved, it goes back by itself.
  const [shownItems, showReservation] = useOptimistic(items, (current, change: { id: string; name: string | null }) =>
    current.map((item) => (item.id === change.id ? { ...item, myReservation: change.name, reserved: change.name !== null } : item)),
  );
  const openItems = shownItems.filter((item) => !item.isDone);
  const doneItems = shownItems.filter((item) => item.isDone);
  const [reservingId, setReservingId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();

  function run(change: { id: string; name: string | null }, action: () => Promise<{ ok: boolean }>) {
    setFailed(false);
    setReservingId(null);
    startTransition(async () => {
      showReservation(change);
      const result = await action().catch(() => ({ ok: false }));
      setFailed(!result.ok);
    });
  }

  function reserve(item: PublicItem, formData: FormData) {
    const reserver = String(formData.get("name") ?? "").trim();
    if (!reserver) return;
    saveName(reserver);
    run({ id: item.id, name: reserver }, () => reserveWish(token, item.id, reserver));
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
        <p className="text-sm text-stone-500">{isWishlist ? strings.shared.wishlistIntro : strings.shared.readOnly}</p>
      </div>

      {failed && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {strings.shared.reserveFailed}
        </p>
      )}

      <div className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {openItems.length === 0 ? (
          <p className="px-5 py-6 text-sm text-stone-500">{strings.shared.empty}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {openItems.map((item) => (
              <li key={item.id} className="px-5 py-3">
                {/* One line: the wish's text wraps, the reserve button stays beside it. */}
                <div className="flex min-h-10 items-center justify-between gap-2">
                  <ItemText item={item} circle={!isWishlist} showAmount={isGroceryType(type)} />
                  {isWishlist &&
                    (item.myReservation !== null ? (
                      <span className="flex shrink-0 items-center gap-2 text-right text-sm">
                        <span className="text-lilac">{strings.shared.reservedByYou(item.myReservation)}</span>
                        <button
                          type="button"
                          onClick={() => run({ id: item.id, name: null }, () => undoReservation(token, item.id))}
                          aria-label={strings.shared.undoItem(item.text)}
                          className="rounded-lg px-2 py-1 text-stone-500 underline hover:text-stone-900 disabled:opacity-50"
                        >
                          {strings.shared.undo}
                        </button>
                      </span>
                    ) : item.reserved ? (
                      <ReservedBadge />
                    ) : reservingId !== item.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFailed(false);
                          setReservingId(item.id);
                        }}
                        aria-label={strings.shared.reserveItem(item.text)}
                        className="shrink-0 rounded-xl bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                      >
                        {strings.shared.reserve}
                      </button>
                    ) : null)}
                </div>
                {item.link && (
                  <div className={`mt-1 ${isWishlist ? "" : "pl-9"}`}>
                    <WishLink
                      link={item.link}
                      certified={item.linkCertified}
                      rating={item.linkRating}
                      reviews={item.linkReviews}
                      priceOre={item.linkPriceOre}
                      priceSource={item.linkPriceSource}
                    />
                  </div>
                )}
                {isWishlist && reservingId === item.id && !item.reserved && (
                  <form action={(formData) => reserve(item, formData)} className="mt-2 flex flex-wrap gap-2">
                    <input
                      name="name"
                      required
                      autoFocus
                      maxLength={MAX_RESERVER_NAME_LENGTH}
                      defaultValue={savedName()}
                      placeholder={strings.shared.yourName}
                      aria-label={strings.shared.yourName}
                      autoComplete="name"
                      className="min-w-0 flex-1 basis-40 rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-stone-900 px-4 py-2 font-medium text-white disabled:opacity-50"
                    >
                      {strings.shared.confirmReserve}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReservingId(null)}
                      className="rounded-xl px-3 py-2 text-stone-600 hover:bg-stone-100"
                    >
                      {strings.shared.cancel}
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {doneItems.length > 0 && (
        <section className="rounded-2xl bg-white/60 ring-1 ring-stone-200">
          <h2 className="px-5 py-3 text-sm font-medium text-stone-600">
            {strings.shared.done} ({doneItems.length})
          </h2>
          <ul className="divide-y divide-stone-100 border-t border-stone-100">
            {doneItems.map((item) => (
              <li key={item.id} className="flex min-h-12 items-center px-5 py-2">
                <ItemText item={item} circle={!isWishlist} showAmount={isGroceryType(type)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The item's text; on other lists than wish lists with a round tick before it (wishes are not ticked off). */
function ItemText({ item, circle, showAmount }: { item: PublicItem; circle: boolean; showAmount: boolean }) {
  const { name, amount, maybe } = showAmount ? splitAmount(item.text) : { name: item.text, amount: null, maybe: false };
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      {circle && (
      <span
        aria-hidden
        className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${
          item.isDone ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300"
        }`}
      >
        {item.isDone && (
          <svg viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[3]">
            <path d="M5 10.5l3.5 3.5L15 7" />
          </svg>
        )}
      </span>
      )}
      <span className={`min-w-0 flex-1 break-words ${item.isDone ? "text-stone-400 line-through" : ""}`}>
        {item.isDone && <span className="sr-only">{strings.shared.done}: </span>}
        {name}
        {item.emoji && (
          <span aria-hidden className="ml-2">
            {item.emoji}
          </span>
        )}
      </span>
      {maybe && <MaybeTag />}
      {amount && <AmountTag amount={amount} />}
    </span>
  );
}

function ReservedBadge() {
  return (
    <span className="shrink-0 rounded-full bg-lilac/20 px-2 py-0.5 text-xs font-medium text-lilac ring-1 ring-lilac/40">
      {strings.shared.reserved}
    </span>
  );
}
