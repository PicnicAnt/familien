"use client";

import { useState, useTransition } from "react";
import { LIST_ICONS, ListIcon } from "@/components/list-icons";
import { strings } from "@/lib/strings";
import { setListMenu } from "../actions";

/** "Vis i menuen" and the list's icon. Saved at once. */
export function ListMenuSettings({
  listId,
  initialShowInMenu,
  initialIcon,
}: {
  listId: string;
  initialShowInMenu: boolean;
  initialIcon: string;
}) {
  const [showInMenu, setShowInMenu] = useState(initialShowInMenu);
  const [icon, setIcon] = useState(initialIcon);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();

  function save(next: { showInMenu: boolean; icon: string }) {
    const previous = { showInMenu, icon };
    setShowInMenu(next.showInMenu);
    setIcon(next.icon);
    setFailed(false);
    startTransition(async () => {
      try {
        await setListMenu(listId, next);
      } catch {
        setShowInMenu(previous.showInMenu);
        setIcon(previous.icon);
        setFailed(true);
      }
    });
  }

  return (
    <section className="space-y-3 rounded-3xl bg-night/60 p-4 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md">
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span>
          <span className="block font-medium">{strings.lists.showInMenu}</span>
          <span className="block text-sm text-stone-500">{strings.lists.showInMenuHint}</span>
        </span>
        <input
          type="checkbox"
          checked={showInMenu}
          disabled={isPending}
          onChange={(event) => save({ showInMenu: event.target.checked, icon })}
          className="size-6 shrink-0 accent-lilac"
        />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-stone-600">{strings.lists.icon}</legend>
        <div className="flex flex-wrap gap-1.5">
          {LIST_ICONS.map((key) => (
            <label
              key={key}
              className={`flex size-11 cursor-pointer items-center justify-center rounded-xl ring-1 has-focus-visible:ring-2 has-focus-visible:ring-lilac ${
                key === icon ? "bg-lilac text-night ring-lilac" : "text-stone-700 ring-[rgba(255,255,255,0.12)] hover:bg-stone-100"
              }`}
            >
              <input
                type="radio"
                name={`icon-${listId}`}
                value={key}
                checked={key === icon}
                disabled={isPending}
                onChange={() => save({ showInMenu, icon: key })}
                className="sr-only"
                aria-label={strings.lists.iconNames[key as keyof typeof strings.lists.iconNames] ?? key}
              />
              <ListIcon icon={key} />
            </label>
          ))}
        </div>
      </fieldset>
      {failed && (
        <p role="alert" className="text-sm text-amber-900">
          {strings.lists.menuSaveFailed}
        </p>
      )}
    </section>
  );
}
