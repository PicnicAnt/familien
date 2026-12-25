"use client";

import { useState } from "react";
import { strings } from "@/lib/strings";
import { addAccess, removeAccess, updateAccess, type AccessEntry } from "./actions";

const t = strings.settings;

/**
 * The people with access. An admin can rename each and make them admin or not (not their own
 * admin role), remove them (not themself), and give someone access.
 */
export function AccessManager({ initial, canManage }: { initial: AccessEntry[]; canManage: boolean }) {
  const [entries, setEntries] = useState(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [admin, setAdminChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Given access before: said so, instead of the general message.
  const [exists, setExists] = useState(false);

  async function add() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const result = await addAccess(name, email, admin).catch(() => ({ ok: false, reason: undefined }) as const);
    setBusy(false);
    setExists(!result.ok && result.reason === "exists");
    if (!result.ok) return setFailed(true);
    setEntries(result.entries);
    setName("");
    setEmail("");
    setAdminChecked(false);
  }

  // The user being edited: their new name and role.
  const [editing, setEditing] = useState<{ id: string; name: string; isAdmin: boolean } | null>(null);

  async function save() {
    if (busy || !editing) return;
    setBusy(true);
    setFailed(false);
    setExists(false);
    const result = await updateAccess(editing.id, editing.name, editing.isAdmin).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setEntries(result.entries);
    setEditing(null);
  }

  async function remove(entry: AccessEntry) {
    if (busy || !confirm(t.accessRemoveConfirm(entry.name))) return;
    setBusy(true);
    setFailed(false);
    setExists(false);
    const result = await removeAccess(entry.id).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (result.ok) setEntries(result.entries);
    else setFailed(true);
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {entries.map((entry) =>
          editing?.id === entry.id ? (
            <li key={entry.id}>
              <form
                className="space-y-3 px-5 py-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                <label className="block">
                  <span className="mb-1 block text-sm text-stone-600">{t.accessName}</span>
                  <input
                    autoFocus
                    value={editing.name}
                    onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                    required
                    maxLength={60}
                    autoComplete="off"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500"
                  />
                  <span className="mt-1 block truncate text-xs text-stone-500">{entry.email}</span>
                </label>
                <label className={`flex min-h-11 items-center gap-3 ${entry.isYou ? "opacity-60" : ""}`}>
                  <input
                    type="checkbox"
                    checked={editing.isAdmin}
                    // Your own admin role stays: there is always an admin left.
                    disabled={entry.isYou}
                    onChange={(event) => setEditing({ ...editing, isAdmin: event.target.checked })}
                    className="size-5 accent-[var(--color-lilac)]"
                  />
                  <span>
                    <span className="block text-sm font-medium text-stone-900">{t.accessAdmin}</span>
                    <span className="block text-xs text-stone-500">{entry.isYou ? t.accessOwnAdmin : t.accessAdminHint}</span>
                  </span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy || !editing.name.trim()}
                    className="min-h-11 rounded-lg bg-lilac px-4 text-sm font-semibold text-night disabled:opacity-50"
                  >
                    {t.accessSave}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="min-h-11 rounded-lg px-4 text-sm font-medium text-stone-700 hover:bg-stone-100"
                  >
                    {t.accessCancel}
                  </button>
                </div>
              </form>
            </li>
          ) : (
          <li key={entry.id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-stone-900">
                {entry.name}
                {entry.isYou && <span className="ml-2 text-xs font-normal text-stone-500">({t.accessYou})</span>}
              </span>
              <span className="block truncate text-xs text-stone-500">{entry.email}</span>
            </span>
            {entry.isAdmin && (
              <span className="shrink-0 rounded-full bg-lilac/15 px-3 py-1.5 text-xs font-medium text-lilac">{t.accessAdmin}</span>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  setEditing({ id: entry.id, name: entry.name, isAdmin: entry.isAdmin });
                }}
                disabled={busy}
                aria-label={t.accessEdit(entry.name)}
                title={t.accessEdit(entry.name)}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
              >
                <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.5 3.5l3 3L7 16l-4 1 1-4z" />
                </svg>
              </button>
            )}
            {canManage && !entry.isYou && (
              <button
                type="button"
                onClick={() => void remove(entry)}
                disabled={busy}
                aria-label={t.accessRemove(entry.name)}
                title={t.accessRemove(entry.name)}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
              >
                <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            )}
          </li>
          ),
        )}
      </ul>

      {!canManage ? (
        <p className="px-1 text-sm text-stone-800">{t.accessOnlyAdmins}</p>
      ) : (
      <form
        className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <h2 className="font-semibold text-stone-900">{t.accessAddTitle}</h2>
        <label className="block">
          <span className="mb-1 block text-sm text-stone-600">{t.accessName}</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={60}
            autoComplete="off"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-stone-600">{t.accessEmail}</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={200}
            autoComplete="off"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500"
          />
          <span className="mt-1 block text-xs text-stone-500">{t.accessAddHint}</span>
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={admin}
            onChange={(event) => setAdminChecked(event.target.checked)}
            className="size-5 accent-[var(--color-lilac)]"
          />
          <span>
            <span className="block text-sm font-medium text-stone-900">{t.accessAdmin}</span>
            <span className="block text-xs text-stone-500">{t.accessAdminHint}</span>
          </span>
        </label>
        {failed && (
          <p role="alert" className="text-sm text-red-600">
            {exists ? t.accessExists : t.accessFailed}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !name.trim() || !email.trim()}
          className="min-h-11 rounded-lg bg-lilac px-4 text-sm font-semibold text-night disabled:opacity-50"
        >
          {t.accessAdd}
        </button>
      </form>
      )}
      {failed && !canManage && (
        <p role="alert" className="text-sm text-red-600">
          {t.accessFailed}
        </p>
      )}
    </div>
  );
}
