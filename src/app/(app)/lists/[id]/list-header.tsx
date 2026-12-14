"use client";

import { useState, useTransition, type ReactNode } from "react";
import { MAX_LIST_NAME_LENGTH } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { deleteList, renameList } from "../actions";

/** The list's name, and under "Rediger": its name, `settings` (menu and icon) and delete. */
export function ListHeader({
  listId,
  initialName,
  settings,
}: {
  listId: string;
  initialName: string;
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
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{name}</h1>
        <button
          type="button"
          onClick={() => setIsOpen((value) => !value)}
          aria-expanded={isOpen}
          className={`shrink-0 rounded-lg px-3 py-2 text-sm hover:bg-stone-200 ${isOpen ? "bg-stone-100 font-medium text-stone-900" : "text-stone-600"}`}
        >
          {isOpen ? strings.lists.doneEditing : strings.lists.editList}
        </button>
      </div>
      {isOpen && (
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
      )}
    </div>
  );
}
