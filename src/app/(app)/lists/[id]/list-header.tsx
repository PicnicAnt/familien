"use client";

import { useState, useTransition, type ReactNode } from "react";
import { MAX_LIST_NAME_LENGTH } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { deleteList, renameList } from "../actions";
import { Fold } from "@/components/fold";
import { ListIcon } from "@/components/list-icons";
import { PageTitle } from "@/components/page-icons";

/** Where ListView puts the list's microphone (beside Rediger) and what it heard (under the name). */
export const voiceSlotId = (listId: string) => `list-voice-${listId}`;
export const voiceMessageSlotId = (listId: string) => `list-voice-message-${listId}`;

/**
 * The list's name, and under "Rediger": its name, `settings` (menu and icon) and delete.
 * Beside Rediger, joined to it, sits the list's microphone: ListView puts it in the slot (and
 * what it heard on the line below), since the list's state lives there.
 */
export function ListHeader({
  listId,
  initialName,
  icon,
  settings,
}: {
  listId: string;
  initialName: string;
  /** The list's own icon (chosen under Rediger), beside its name as in the menu. */
  icon: string;
  settings: ReactNode;
}) {
  const [name, setName] = useState(initialName);
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function save(formData: FormData) {
    const value = String(formData.get("name") ?? "").trim();
    if (!value || value === name) return;
    const previous = name;
    setName(value);
    startTransition(async () => {
      try {
        await renameList(listId, value);
      } catch {
        setName(previous);
      }
    });
  }

  function remove() {
    if (!window.confirm(strings.lists.confirmDeleteList(name))) return;
    startTransition(() => deleteList(listId));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <PageTitle icon={<ListIcon icon={icon} size={26} />}>{name}</PageTitle>
        <div className="sky-chip flex shrink-0 items-stretch rounded-lg">
        <button
          type="button"
          onClick={() => setIsOpen((value) => !value)}
          aria-expanded={isOpen}
          className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm ${isOpen ? "bg-stone-100 font-medium text-stone-900 hover:bg-stone-200" : ""}`}
        >
          <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
            {isOpen ? (
              // A tick: done editing.
              <path d="m4.5 10.5 3.5 3.5 7.5-8" />
            ) : (
              // A pencil.
              <path d="M13.5 3.5a2.1 2.1 0 0 1 3 3L7 16l-4 1 1-4 9.5-9.5Z" />
            )}
          </svg>
          {isOpen ? strings.lists.doneEditing : strings.lists.editList}
        </button>
        {/* Rediger | microphone. Hidden while empty (no speech recognition in this browser). */}
        <span id={voiceSlotId(listId)} className="flex items-center border-l border-[rgba(255,255,255,0.16)] empty:hidden" />
        </div>
      </div>
      <div id={voiceMessageSlotId(listId)} className="empty:hidden" />
      <Fold open={isOpen}>
        <section className="space-y-4 rounded-3xl bg-night/60 p-4 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md">
          <form action={save} className="flex items-center gap-2">
            <input
              name="name"
              key={name}
              defaultValue={name}
              required
              maxLength={MAX_LIST_NAME_LENGTH}
              aria-label={strings.lists.newListName}
              className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-stone-900 px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {strings.lists.rename}
            </button>
          </form>
          {settings}
          <div className="border-t border-stone-200 pt-3">
            <button
              type="button"
              onClick={remove}
              disabled={isPending}
              className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {strings.lists.deleteList}
            </button>
          </div>
        </section>
      </Fold>
    </div>
  );
}
