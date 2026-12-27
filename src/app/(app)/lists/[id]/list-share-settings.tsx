"use client";

import { useState, useTransition } from "react";
import type { ListType } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { setListShared } from "../actions";

/**
 * "Del" on a shared wish list (next to "Reservationer") or plan: the phone's own share sheet where
 * there is one, else the link is copied.
 */
export function CopyShareLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const [shownUrl, setShownUrl] = useState<string | null>(null);

  async function copy() {
    const url = `${window.location.origin}/del/${token}`;
    if (navigator.share) {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        // Closing the share sheet is not a failure; anything else falls back to copying.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (plain http on the LAN): show the link so it can be copied by hand.
      setShownUrl(url);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        className="sky-chip flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="size-4 fill-none stroke-current stroke-2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
        </svg>
        <span aria-live="polite">
          {copied ? strings.lists.copied : strings.lists.copyShareLink}
        </span>
      </button>
      {shownUrl && (
        <input
          readOnly
          autoFocus
          value={shownUrl}
          aria-label={strings.lists.shareLink}
          onFocus={(event) => event.currentTarget.select()}
          className="order-last w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
        />
      )}
    </>
  );
}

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
  const url =
    token && typeof window !== "undefined"
      ? `${window.location.origin}/del/${token}`
      : "";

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
            {type === "wishlist"
              ? strings.lists.shareHintWishlist
              : type === "plan"
                ? strings.plan.shareHint
                : strings.lists.shareHint}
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
          {/* Wish lists and plans have "Del" on the page itself instead. */}
          {type !== "wishlist" && type !== "plan" && (
            <button
              type="button"
              onClick={(event) =>
                copy(
                  event.currentTarget
                    .previousElementSibling as HTMLInputElement | null,
                )
              }
              className="shrink-0 rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white"
            >
              {copied ? strings.lists.copied : strings.lists.copyLink}
            </button>
          )}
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
