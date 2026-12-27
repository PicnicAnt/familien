"use client";

import { useRef, useState, type ReactNode } from "react";
import { cancelAiWork } from "@/lib/ai-cancel";
import { formatPrice } from "@/lib/stores";
import { MAX_LINK_LENGTH, isShopLink, linkDomain, newId, parseLink, trustpilotUrl } from "@/lib/list-types";
import { strings } from "@/lib/strings";

/** Where a wish can be bought: the shop's domain, opening in a new tab, whether it has the e-mærke, and its reviews on Trustpilot. */
export function WishLink({
  link,
  certified = null,
  rating = null,
  reviews = null,
  priceOre = null,
  priceSource = null,
}: {
  link: string;
  /** Whether the shop has the e-mærke (null: not known yet), its stars there, and its certificate page. */
  certified?: boolean | null;
  rating?: number | null;
  reviews?: string | null;
  /** The price at the shop (øre), and the price comparison page it was the cheapest on. */
  priceOre?: number | null;
  priceSource?: string | null;
}) {
  const domain = linkDomain(link);
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      {/* One tag: the shop's link, its e-mærke and its reviews. */}
      <span className="inline-flex max-w-full items-center overflow-hidden rounded-full bg-lilac/15 text-xs font-medium text-lilac ring-1 ring-lilac/30">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={strings.lists.buyAt(domain)}
        className="inline-flex min-w-0 items-center gap-1 py-0.5 pr-2 pl-2 hover:bg-lilac/25"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="size-3 shrink-0 fill-none stroke-current stroke-2"
        >
          <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
        </svg>
        <span className="truncate">{domain}</span>
      </a>
      {isShopLink(link) && (
        <>
          {certified !== null && <Certificate certified={certified} rating={rating} page={reviews} />}
          <a
            href={trustpilotUrl(link)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={strings.lists.trustpilotFor(domain)}
            className={`${PART} hover:bg-lilac/25`}
          >
            Trustpilot
          </a>
        </>
      )}
      </span>
      {priceOre !== null && <LinkPrice priceOre={priceOre} source={priceSource} />}
    </span>
  );
}

/** "Prisjagt" / "PriceRunner" for the price comparison page. */
function comparisonName(source: string | null): string {
  if (!source) return "";
  const domain = linkDomain(source);
  if (domain.includes("prisjagt")) return "Prisjagt";
  if (domain.includes("pricerunner")) return "PriceRunner";
  return domain;
}

/** The shop's price, linking to the price comparison it was the cheapest good shop on. */
function LinkPrice({ priceOre, source }: { priceOre: number; source: string | null }) {
  const price = formatPrice(priceOre);
  const label = source ? strings.lists.linkPrice(price, comparisonName(source)) : strings.lists.linkPriceOnPage(price);
  const className = "text-xs font-semibold text-stone-700 tabular-nums";
  return source ? (
    <a href={source} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={`${className} hover:underline`}>
      {price}
    </a>
  ) : (
    <span className={className} title={label} aria-label={label}>
      {price}
    </span>
  );
}

const PART = "inline-flex shrink-0 items-center gap-1 border-l border-lilac/30 py-0.5 pr-2 pl-1.5";

/** Whether the shop has the e-mærke, with its stars there if any ("✓ e-mærket ★ 4,9"), linking to its certificate. */
function Certificate({ certified, rating, page }: { certified: boolean; rating: number | null; page: string | null }) {
  if (!certified || !page) {
    return (
      <span title={strings.lists.notCertifiedHint} className={`${PART} text-stone-500`}>
        {strings.lists.notCertified}
      </span>
    );
  }
  const stars = rating?.toLocaleString("da-DK", { minimumFractionDigits: 1 });
  const label = strings.lists.certifiedLabel(stars ?? null);
  return (
    <a href={page} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={`${PART} hover:bg-lilac/25`}>
      <span aria-hidden>✓ {strings.lists.certified}</span>
      {stars && (
        <span aria-hidden className="tabular-nums">
          <span className="text-[#ffd166]">★</span> {stars}
        </span>
      )}
    </a>
  );
}

/**
 * A wish's link on the family's list, in three parts for the wish's row: the find-shop
 * button (left of the text), the link button (right of it; adds, changes or, left empty,
 * removes the link) and what goes under the text (the link, or the field while editing).
 * Without onSave/onFind (other lists) the parts are null.
 */
export function useWishLinkEditor({
  link,
  certified,
  rating,
  reviews,
  priceOre,
  priceSource,
  itemText,
  onSave,
  onFind,
}: {
  link: string | null;
  certified: boolean | null;
  rating: number | null;
  reviews: string | null;
  priceOre: number | null;
  priceSource: string | null;
  itemText: string;
  onSave?: (link: string | null) => void;
  /** "Find side": Claude looks for the cheapest good shop. `token` lets it be stopped. */
  onFind?: (token: string) => Promise<"ok" | "vague" | "none" | "error" | "stopped">;
}): { findButton: ReactNode; linkButton: ReactNode; body: ReactNode } {
  const [isEditing, setIsEditing] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [isFinding, setIsFinding] = useState(false);
  const [findMessage, setFindMessage] = useState<string | null>(null);

  const findToken = useRef<string | null>(null);

  /** A tap while it looks stops it: the result is then thrown away. */
  function stopFinding() {
    if (findToken.current) cancelAiWork(findToken.current);
    findToken.current = null;
    setIsFinding(false);
  }

  async function find() {
    const token = newId();
    findToken.current = token;
    setIsFinding(true);
    setFindMessage(null);
    const result = await (onFind?.(token) ?? Promise.resolve("error" as const)).catch(() => "error" as const);
    if (findToken.current !== token) return;
    findToken.current = null;
    setIsFinding(false);
    if (result === "vague") setFindMessage(strings.lists.findShopVague);
    else if (result === "none" || result === "error")
      setFindMessage(result === "none" ? strings.lists.findShopNone : strings.lists.findShopError);
  }

  function save(raw: string) {
    setFindMessage(null);
    if (!raw.trim()) {
      setIsEditing(false);
      if (link !== null) onSave?.(null);
      return;
    }
    const value = parseLink(raw);
    if (!value) {
      setInvalid(true);
      return;
    }
    setIsEditing(false);
    setInvalid(false);
    // The same link again still looks up a missing e-mærke or price.
    if (value !== link || certified === null || priceOre === null) onSave?.(value);
  }

  if (!onSave || !onFind) return { findButton: null, linkButton: null, body: null };

  // Right of the text without a link; with one, under the find button, on the link's line.
  const linkIcon = (size: string) => (
    <button
      type="button"
      onClick={() => setIsEditing(true)}
      aria-label={`${link ? strings.lists.editLink : strings.lists.addLink}: ${itemText}`}
      title={link ? strings.lists.editLink : strings.lists.addLink}
      className={`flex ${size} shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800`}
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round">
        <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
      </svg>
    </button>
  );
  const linkButton = link ? null : linkIcon("size-10");

  const findOnly = (
    <button
      type="button"
      onClick={isFinding ? stopFinding : find}
      aria-busy={isFinding}
      aria-label={isFinding ? `${strings.lists.findingShop} ${strings.ai.stopHint}` : strings.lists.findShopFor(itemText)}
      title={isFinding ? strings.lists.findingShop : strings.lists.findShop}
      className={`relative flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 ${
        isFinding ? "ai-busy" : ""
      }`}
    >
      <svg aria-hidden viewBox="0 0 20 20" className="ai-icon size-4 fill-none stroke-current stroke-2">
        <circle cx="8.5" cy="8.5" r="5" />
        <path d="M12.5 12.5L17 17" />
      </svg>
    </button>
  );
  const findButton = link ? (
    <div className="flex shrink-0 flex-col">
      {findOnly}
      {/* As tall as the link chip beside it, so their middles line up. */}
      <div className="-mt-1 flex">{linkIcon("h-5 w-10")}</div>
    </div>
  ) : (
    findOnly
  );

  if (isEditing) {
    const body = (
      <div className="pb-2">
        <input
          type="url"
          autoFocus
          defaultValue={link ?? ""}
          maxLength={MAX_LINK_LENGTH}
          placeholder={strings.lists.linkPlaceholder}
          aria-label={strings.lists.linkFor(itemText)}
          aria-invalid={invalid}
          enterKeyHint="done"
          onBlur={(event) => save(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setInvalid(false);
              setIsEditing(false);
            }
          }}
          className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-500"
        />
        {invalid && (
          <p role="alert" className="mt-1 text-xs text-amber-900">
            {strings.lists.linkInvalid}
          </p>
        )}
      </div>
    );
    return { findButton, linkButton, body };
  }

  const body =
    link || findMessage ? (
      <div className="-mt-1 flex min-h-7 flex-wrap items-center gap-1.5 pb-2">
        {link && (
          <WishLink link={link} certified={certified} rating={rating} reviews={reviews} priceOre={priceOre} priceSource={priceSource} />
        )}
        {findMessage && (
          <p role="alert" className="w-full text-xs text-amber-900">
            {findMessage}
          </p>
        )}
      </div>
    ) : null;
  return { findButton, linkButton, body };
}
