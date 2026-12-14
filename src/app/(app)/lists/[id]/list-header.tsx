"use client";

import { useState, useTransition, type ReactNode } from "react";
import { MAX_LIST_NAME_LENGTH } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { deleteList, renameList } from "../actions";

/** The list's name with rename, "Menu og ikon" (opens `settings`) and delete. */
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
  const [isEditing, setIsEditing] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isPending, startTransition] = useTransition();

  function save(formData: FormData) {
    const value = String(formData.get("name") ?? "").trim();
    setIsEditing(false);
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

  if (isEditing) {
    return (
      <form action={save} className="flex flex-wrap items-center gap-2">
        <input
          name="name"
          defaultValue={name}
          autoFocus
          required
          maxLength={MAX_LIST_NAME_LENGTH}
          aria-label={strings.lists.newListName}
          onKeyDown={(event) => {
            if (event.key === "Escape") setIsEditing(false);
          }}
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xl font-semibold"
        />
        <button
          type="submit"
          className="rounded-xl bg-stone-900 px-4 py-2 font-medium text-white"
        >
          {strings.lists.save}
        </button>
        <button
          type="button"
          onClick={() => setIsEditing(false)}
          className="rounded-xl px-3 py-2 text-stone-600 hover:bg-stone-200"
        >
          {strings.lists.cancel}
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {name}
        </h1>
        <div className="flex gap-1 text-sm">
          <button
            type="button"
            onClick={() => setShowSettings((value) => !value)}
            aria-expanded={showSettings}
            className={`rounded-lg px-3 py-2 hover:bg-stone-200 ${showSettings ? "bg-stone-100 text-stone-900" : "text-stone-600"}`}
          >
            {strings.lists.menuSettings}
          </button>
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            disabled={isPending}
            className="rounded-lg px-3 py-2 text-stone-600 hover:bg-stone-200"
          >
            {strings.lists.rename}
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={isPending}
            className="rounded-lg px-3 py-2 text-red-700 hover:bg-red-50"
          >
            {strings.lists.deleteList}
          </button>
        </div>
      </div>
      {showSettings && settings}
    </div>
  );
}
