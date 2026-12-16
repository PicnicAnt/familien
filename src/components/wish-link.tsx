"use client";

import { useState } from "react";
import { MAX_LINK_LENGTH, linkDomain, parseLink } from "@/lib/list-types";
import { strings } from "@/lib/strings";

/** Where a wish can be bought: the shop's domain, opening in a new tab. */
export function WishLink({ link }: { link: string }) {
  const domain = linkDomain(link);
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={strings.lists.buyAt(domain)}
      className="inline-flex max-w-full items-center gap-1 rounded-full bg-lilac/15 px-2 py-0.5 text-xs font-medium text-lilac ring-1 ring-lilac/30 hover:bg-lilac/25"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-3 shrink-0 fill-none stroke-current stroke-2">
        <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
      </svg>
      <span className="truncate">{domain}</span>
    </a>
  );
}

/**
 * A wish's link on the family's list: shown, and added, changed or removed (left empty)
 * with a small field.
 */
export function WishLinkEditor({
  link,
  itemText,
  onSave,
}: {
  link: string | null;
  itemText: string;
  onSave: (link: string | null) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [invalid, setInvalid] = useState(false);

  function save(raw: string) {
    if (!raw.trim()) {
      setIsEditing(false);
      if (link !== null) onSave(null);
      return;
    }
    const value = parseLink(raw);
    if (!value) {
      setInvalid(true);
      return;
    }
    setIsEditing(false);
    setInvalid(false);
    if (value !== link) onSave(value);
  }

  if (isEditing) {
    return (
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
  }

  return (
    <div className="-mt-1 flex flex-wrap items-center gap-2 pb-2">
      {link && <WishLink link={link} />}
      <button
        type="button"
        onClick={() => setIsEditing(true)}
        aria-label={`${link ? strings.lists.editLink : strings.lists.addLink}: ${itemText}`}
        className="rounded px-1 text-xs text-stone-500 hover:text-stone-800"
      >
        {link ? strings.lists.editLink : strings.lists.addLink}
      </button>
    </div>
  );
}
