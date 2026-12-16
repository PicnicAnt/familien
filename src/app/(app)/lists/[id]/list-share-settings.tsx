"use client";

import { useState, useTransition } from "react";
import type { ListType } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { setListShared } from "../actions";

/** "Del med et link": a read-only public link to the list, which can be turned off again. */
export function ListShareSettings({
  listId,
  type,
  initialToken,
}: {
  listId: string;
  type: ListType;
  initialToken: string | null;
}) {
  const [token, setToken] = useState(initialToken);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Only rendered once "Rediger" is open, so always in the browser.
  const url = token && typeof window !== "undefined" ? `${window.location.origin}/del/${token}` : "";

  function toggle(shared: boolean) {
    setFailed(false);
    setCopied(false);
    startTransition(async () => {
      try {
        setToken(await setListShared(listId, shared));
      } catch {
        setFailed(true);
      }
    });
  }

  async function copy(input: HTMLInputElement | null) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard (plain http on the LAN): select the link so it can be copied by hand.
      input?.select();
    }
  }

  return (
    <div className="space-y-2 border-t border-stone-200 pt-3">
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span>
          <span className="block font-medium">{strings.lists.share}</span>
          <span className="block text-sm text-stone-500">
            {type === "wishlist" ? strings.lists.shareHintWishlist : strings.lists.shareHint}
          </span>
        </span>
        <input
          type="checkbox"
          checked={token !== null}
          disabled={isPending}
          onChange={(event) => toggle(event.target.checked)}
          className="size-6 shrink-0 accent-lilac"
        />
      </label>
      {token && (
        <div className="flex items-center gap-2">
          <input
            id={`share-${listId}`}
            readOnly
            value={url}
            aria-label={strings.lists.shareLink}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={(event) => copy(event.currentTarget.previousElementSibling as HTMLInputElement | null)}
            className="shrink-0 rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white"
          >
            {copied ? strings.lists.copied : strings.lists.copyLink}
          </button>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm text-amber-900">
          {strings.lists.shareSaveFailed}
        </p>
      )}
    </div>
  );
}
