"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { StoreIcon } from "@/components/store-icon";
import type { Recommendation } from "@/lib/store-recommendation";
import { formatKroner, STORES, storeName } from "@/lib/stores";
import { strings } from "@/lib/strings";

const t = strings.lists;

/**
 * The stores whose offers show under the items, in place of "Vis tilbud" once offers are
 * on. Opens a list of every store with what it saves on this list. With none ticked no
 * offers show; "Skjul tilbud" turns them off.
 */
export function OfferStorePicker({
  chosen,
  recommendation,
  failed,
  onChange,
  onHide,
}: {
  chosen: string[];
  /** Null while offers are looked up. */
  recommendation: Recommendation | null;
  failed: boolean;
  onChange: (stores: string[]) => void;
  onHide: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const loading = recommendation === null && !failed;
  const savingOf = (storeId: string) => recommendation?.perStore.find((store) => store.storeId === storeId);
  // The recommended stores first, then the rest by saving.
  const stores = [...STORES].sort((a, b) => (savingOf(b.id)?.saving ?? -1) - (savingOf(a.id)?.saving ?? -1));

  function toggle(storeId: string) {
    const next = chosen.includes(storeId) ? chosen.filter((id) => id !== storeId) : [...chosen, storeId];
    onChange(next);
  }

  let label: ReactNode;
  if (loading) label = t.findingOffers;
  else if (failed) label = t.offersUnavailable;
  else if (chosen.length === 0) label = recommendation?.stores.length ? t.chooseStore : t.noOffersShort;
  else
    label = (
      <>
        <span className="flex -space-x-1.5">
          {chosen.map((id) => (
            <StoreIcon key={id} storeId={id} size={20} className="rounded-full ring-2 ring-white" />
          ))}
        </span>
        <span className="truncate">{chosen.length === 1 ? storeName(chosen[0]) : t.storesChosen(chosen.length)}</span>
      </>
    );

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${t.offerStoresLabel}: ${loading || failed ? label : chosen.map(storeName).join(", ")}`}
        className={`relative flex max-w-64 items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900 ${
          // Rainbow while Claude matches the offers.
          loading ? "ai-border animate-pulse" : ""
        }`}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-current stroke-2">
          <path d="M10.5 3H16a1 1 0 0 1 1 1v5.5l-7.5 7.5L3 10.5 10.5 3Z" />
          <circle cx="13.5" cy="6.5" r="1" />
        </svg>
        {label}
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className={`size-4 shrink-0 fill-none stroke-current stroke-2 transition ${open ? "rotate-180" : ""}`}
        >
          <path d="m5 8 5 5 5-5" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="group"
          aria-label={t.offerStoresLabel}
          className="absolute top-full left-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-stone-200"
        >
          {stores.map((store) => {
            const saving = savingOf(store.id);
            const selected = chosen.includes(store.id);
            const recommended = recommendation?.stores.includes(store.id) ?? false;
            return (
              <button
                key={store.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggle(store.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-stone-100 ${
                  saving ? "" : "opacity-60"
                }`}
              >
                <StoreIcon storeId={store.id} size={28} className="rounded-full" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium text-stone-900">
                    {store.name}
                    {recommended && (
                      <span className="rounded-full bg-mint/20 px-1.5 text-[11px] font-semibold text-mint">
                        {t.recommended}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-stone-500">
                    {saving ? (
                      <>
                        {saving.saving > 0 && (
                          // Estimated from normal prices, partly Claude's: marked like other AI estimates.
                          <span className="ai-border relative mr-1 inline-block rounded px-1 font-medium text-stone-800">
                            {t.storeSaving(formatKroner(saving.saving))}
                          </span>
                        )}
                        {t.storeItems(saving.items)}
                      </>
                    ) : (
                      t.noStoreOffers
                    )}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md ring-1 ${
                    selected ? "bg-mint text-night ring-mint" : "ring-stone-300"
                  }`}
                >
                  {selected && (
                    <svg viewBox="0 0 20 20" className="size-3.5 fill-none stroke-current stroke-[3]">
                      <path d="m5 10 3.5 3.5L15 7" />
                    </svg>
                  )}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onHide();
            }}
            className="mt-1 w-full rounded-lg border-t border-stone-200 px-2.5 py-2 text-left text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            {t.hideOffers}
          </button>
        </div>
      )}
    </div>
  );
}
