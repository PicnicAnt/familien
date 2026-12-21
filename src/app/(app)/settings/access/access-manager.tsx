"use client";

import { useState } from "react";
import { strings } from "@/lib/strings";
import { addAccess, removeAccess, setAdmin, type AccessEntry } from "./actions";

const t = strings.settings;

/**
 * The people with access. An admin can remove each (not themself), make them admin or not, and
 * give someone access; the others only see who has it.
 */
export function AccessManager({ initial, canManage }: { initial: AccessEntry[]; canManage: boolean }) {
  const [entries, setEntries] = useState(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [admin, setAdminChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function add() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const result = await addAccess(name, email, admin).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setEntries(result.entries);
    setName("");
    setEmail("");
    setAdminChecked(false);
  }

  async function toggleAdmin(entry: AccessEntry) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const result = await setAdmin(entry.id, !entry.isAdmin).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (result.ok) setEntries(result.entries);
    else setFailed(true);
  }

  async function remove(entry: AccessEntry) {
    if (busy || !confirm(t.accessRemoveConfirm(entry.name))) return;
    setBusy(true);
    setFailed(false);
    const result = await removeAccess(entry.id).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (result.ok) setEntries(result.entries);
    else setFailed(true);
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {entries.map((entry) => (
          <li key={entry.id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-stone-900">
                {entry.name}
                {entry.isYou && <span className="ml-2 text-xs font-normal text-stone-500">({t.accessYou})</span>}
              </span>
              <span className="block truncate text-xs text-stone-500">{entry.email}</span>
            </span>
            {/* The role: an admin can change the others' (not their own, so one is always left). */}
            {canManage && !entry.isYou ? (
              <button
                type="button"
                onClick={() => void toggleAdmin(entry)}
                disabled={busy}
                aria-pressed={entry.isAdmin}
                aria-label={entry.isAdmin ? t.accessUnmakeAdmin(entry.name) : t.accessMakeAdmin(entry.name)}
                title={entry.isAdmin ? t.accessUnmakeAdmin(entry.name) : t.accessMakeAdmin(entry.name)}
                className={`min-h-8 shrink-0 rounded-full px-3 text-xs font-medium disabled:opacity-50 ${
                  entry.isAdmin ? "bg-lilac/15 text-lilac" : "text-stone-400 ring-1 ring-stone-300 hover:text-stone-700"
                }`}
              >
                {t.accessAdmin}
              </button>
            ) : (
              entry.isAdmin && (
                <span className="shrink-0 rounded-full bg-lilac/15 px-3 py-1.5 text-xs font-medium text-lilac">{t.accessAdmin}</span>
              )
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
        ))}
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
            {t.accessFailed}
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
