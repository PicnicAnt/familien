"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Avatar } from "@/components/avatar";
import { Fold } from "@/components/fold";
import { MAX_ITEM_LENGTH, MAX_NOTE_LENGTH, MAX_RESERVER_NAME_LENGTH, newId, splitItemText, type ListItemDto } from "@/lib/list-types";
import { cleanName, formatPlanDate, MAX_RESPONSIBLE, planCountdown, splitPlan, splitTime } from "@/lib/plans";
import { strings } from "@/lib/strings";
import { deleteItem, setItemDone } from "../actions";
import { addPlanItems, putOnShoppingList, setPlanDate, updatePlanItem, type PlanPoint } from "../plan-actions";
import { CopyShareLink } from "./list-share-settings";
import { WishPhotoButton } from "./wish-photo-button";

const POLL_INTERVAL_MS = 5000;

export type PlanMember = { name: string; color: string };

/** Whose points are shown: everyone's, those nobody has taken, or one person's. */
type Filter = { kind: "all" } | { kind: "nobody" } | { kind: "person"; name: string };

/**
 * A plan for an occasion: its day, a programme (points with a time) and tasks, each with who does
 * it. Tapping a point opens it for editing. Kept up to date with other phones like the lists.
 */
export function PlanView({
  listId,
  initialItems,
  eventDate,
  today,
  members,
  shareToken,
}: {
  listId: string;
  initialItems: ListItemDto[];
  eventDate: string | null;
  today: string;
  members: PlanMember[];
  shareToken: string | null;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The server's answer must not overwrite changes still on their way there.
  const pendingRef = useRef(0);
  const versionRef = useRef(0);

  const refetch = useCallback(async () => {
    const startedAt = versionRef.current;
    try {
      const response = await fetch(`/api/lists/${listId}/items`, { cache: "no-store" });
      if (response.status === 401) return router.replace("/login");
      if (response.status === 404) return router.replace("/lists");
      if (!response.ok) return;
      const data = (await response.json()) as { items: ListItemDto[] };
      if (versionRef.current === startedAt && pendingRef.current === 0) setItems(data.items);
    } catch {
      // Offline: try again on the next tick.
    }
  }, [listId, router]);

  useEffect(() => {
    const load = () => {
      if (document.visibilityState === "visible") void refetch();
    };
    const first = setTimeout(load, 0);
    const timer = setInterval(load, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [refetch]);

  /** Shows a change at once, saves it and takes the server's version. */
  async function mutate(optimistic: (current: ListItemDto[]) => ListItemDto[], save: () => Promise<ListItemDto[]>) {
    setError(null);
    setItems(optimistic);
    versionRef.current++;
    pendingRef.current++;
    try {
      const fresh = await save();
      pendingRef.current--;
      if (pendingRef.current === 0) setItems(fresh);
    } catch {
      pendingRef.current--;
      setError(strings.lists.syncError);
      await refetch();
    }
  }

  const { programme, openTasks, doneTasks } = splitPlan(items);
  const toDo = [...programme, ...openTasks];
  const colors = new Map(members.map((member) => [member.name, member.color]));
  // The family first, then everyone else the plan mentions.
  const others = [...new Set(items.flatMap((item) => item.responsible))].filter((name) => !colors.has(name)).sort((a, b) => a.localeCompare(b, "da"));
  const people = [...members.map((member) => member.name), ...others];
  const countOf = (name: string) => toDo.filter((item) => item.responsible.includes(name)).length;
  const unassigned = openTasks.filter((item) => item.responsible.length === 0).length;
  const involved = people.filter((name) => countOf(name) > 0 || (filter.kind === "person" && filter.name === name));

  const shown = (item: ListItemDto) =>
    item.id === editingId ||
    filter.kind === "all" ||
    (filter.kind === "nobody" ? item.time === null && item.responsible.length === 0 : item.responsible.includes(filter.name));
  const shownProgramme = programme.filter(shown);
  const shownTasks = openTasks.filter(shown);
  const shownDone = doneTasks.filter(shown);

  function add(texts: string[]) {
    // While one person's points are shown, a new one is theirs, so it doesn't vanish at once.
    const responsible = filter.kind === "person" ? [filter.name] : [];
    const points = texts.map((text) => ({ id: newId(), ...splitTime(text), note: null, responsible }));
    if (points.length === 0) return;
    void mutate(
      (current) => [
        ...current,
        ...points.map((item, index) => ({
          ...item,
          emoji: null,
          isDone: false,
          sortOrder: current.length + index,
          link: null,
          linkCertified: null,
          linkRating: null,
          linkReviews: null,
          linkPriceOre: null,
          linkPriceSource: null,
          reservation: null,
          onShoppingList: false,
        })),
      ],
      () => addPlanItems(listId, points),
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    add(splitItemText(draft));
    setDraft("");
  }

  function toggle(item: ListItemDto) {
    const isDone = !item.isDone;
    void mutate(
      (current) => current.map((existing) => (existing.id === item.id ? { ...existing, isDone } : existing)),
      () => setItemDone(listId, item.id, isDone),
    );
  }

  function save(item: ListItemDto, point: PlanPoint) {
    setEditingId(null);
    void mutate(
      (current) => current.map((existing) => (existing.id === item.id ? { ...existing, ...point } : existing)),
      () => updatePlanItem(listId, item.id, point),
    );
  }

  function remove(item: ListItemDto) {
    setEditingId(null);
    void mutate(
      (current) => current.filter((existing) => existing.id !== item.id),
      () => deleteItem(listId, item.id),
    );
  }

  function toShopping(item: ListItemDto) {
    let missing = false;
    void mutate(
      (current) => current.map((existing) => (existing.id === item.id ? { ...existing, onShoppingList: true } : existing)),
      async () => {
        const fresh = await putOnShoppingList(listId, item.id);
        missing = fresh === null;
        return fresh ?? items;
      },
    ).then(() => {
      if (missing) setError(strings.overview.noShoppingList);
    });
  }

  const row = (item: ListItemDto) => (
    <li key={item.id}>
      {editingId === item.id ? (
        <PointEditor
          item={item}
          people={people}
          colors={colors}
          onSave={(point) => save(item, point)}
          onCancel={() => setEditingId(null)}
          onDelete={() => remove(item)}
          onShopping={() => toShopping(item)}
        />
      ) : (
        <PointRow item={item} colors={colors} onToggle={() => toggle(item)} onEdit={() => setEditingId(item.id)} />
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <PlanDate listId={listId} eventDate={eventDate} today={today} />
        <WishPhotoButton
          listId={listId}
          type="plan"
          onAdded={(fresh) => {
            if (pendingRef.current === 0) {
              versionRef.current++;
              setItems(fresh);
            } else void refetch();
          }}
        />
        {shareToken && <CopyShareLink token={shareToken} />}
      </div>

      {(involved.length > 0 || unassigned > 0) && (
        <div role="group" aria-label={strings.plan.filterLabel} className="flex flex-wrap gap-2">
          <FilterChip active={filter.kind === "all"} onClick={() => setFilter({ kind: "all" })}>
            {strings.plan.everyone}
          </FilterChip>
          {involved.map((name) => (
            <FilterChip
              key={name}
              active={filter.kind === "person" && filter.name === name}
              onClick={() => setFilter({ kind: "person", name })}
              count={countOf(name)}
            >
              {name}
            </FilterChip>
          ))}
          {(unassigned > 0 || filter.kind === "nobody") && (
            <FilterChip active={filter.kind === "nobody"} onClick={() => setFilter({ kind: "nobody" })} count={unassigned}>
              {strings.plan.nobody}
            </FilterChip>
          )}
        </div>
      )}

      <form onSubmit={submit} className="space-y-1.5">
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (!/\r?\n/.test(text.trim())) return;
              event.preventDefault();
              add(splitItemText(text));
            }}
            maxLength={MAX_ITEM_LENGTH}
            enterKeyHint="done"
            autoComplete="off"
            placeholder={strings.plan.addPlaceholder}
            aria-label={strings.plan.addPlaceholder}
            aria-describedby="plan-add-hint"
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
          />
          <button type="submit" className="shrink-0 rounded-xl bg-stone-900 px-4 py-3 font-medium text-white hover:bg-stone-700">
            {strings.lists.addButton}
          </button>
        </div>
        <p id="plan-add-hint" className="px-1 text-sm text-stone-700">
          {strings.plan.addHint}
        </p>
      </form>

      {error && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </p>
      )}

      {shownProgramme.length > 0 && (
        <PlanSection title={strings.plan.programme}>{shownProgramme.map(row)}</PlanSection>
      )}

      <PlanSection title={strings.plan.tasks} empty={shownTasks.length === 0 ? strings.plan.noTasks : undefined}>
        {shownTasks.map(row)}
      </PlanSection>

      {shownDone.length > 0 && (
        <section className="rounded-2xl bg-white/60 ring-1 ring-stone-200">
          <h2>
            <button
              type="button"
              onClick={() => setShowDone((value) => !value)}
              aria-expanded={showDone}
              className="flex min-h-12 w-full items-center justify-between px-5 text-sm font-medium text-stone-600"
            >
              {strings.lists.doneSection(shownDone.length)}
              <svg aria-hidden viewBox="0 0 20 20" className={`size-4 fill-none stroke-current stroke-2 transition ${showDone ? "rotate-180" : ""}`}>
                <path d="M5 7.5l5 5 5-5" />
              </svg>
            </button>
          </h2>
          <Fold open={showDone}>
            <ul className="divide-y divide-stone-100 border-t border-stone-100">{shownDone.map(row)}</ul>
          </Fold>
        </section>
      )}
    </div>
  );
}

function PlanSection({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <h2 className="px-5 pt-4 pb-1 font-semibold">{title}</h2>
      {empty ? (
        <p className="px-5 pt-1 pb-5 text-sm text-stone-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-stone-100 pb-1">{children}</ul>
      )}
    </section>
  );
}

function FilterChip({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ${
        active ? "bg-stone-900 text-white" : "sky-chip"
      }`}
    >
      {children}
      {count !== undefined && <span className="tabular-nums opacity-70">{count}</span>}
    </button>
  );
}

/** The plan's day and how far away it is; a tap changes it. */
function PlanDate({ listId, eventDate, today }: { listId: string; eventDate: string | null; today: string }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();

  function save(value: string) {
    // The browser gives "" while a date is being typed, and when it is cleared.
    if (value === (eventDate ?? "")) return;
    setFailed(false);
    startTransition(async () => {
      try {
        await setPlanDate(listId, value || null);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div className="min-w-0 space-y-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={eventDate ? strings.plan.changeDate(formatPlanDate(eventDate)) : undefined}
        className="sky-chip min-h-10 rounded-lg px-3 py-2 text-left text-sm font-medium"
      >
        {eventDate ? (
          <>
            <span className="inline-block first-letter:uppercase">{formatPlanDate(eventDate)}</span>
            <span className="text-mint"> · {planCountdown(eventDate, today)}</span>
          </>
        ) : (
          strings.plan.chooseDate
        )}
      </button>
      <Fold open={open}>
        <input
          type="date"
          defaultValue={eventDate ?? ""}
          disabled={isPending}
          onBlur={(event) => save(event.currentTarget.value)}
          onChange={(event) => {
            if (event.currentTarget.value) save(event.currentTarget.value);
          }}
          aria-label={strings.plan.date}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
        />
      </Fold>
      {failed && (
        <p role="alert" className="text-sm text-amber-900">
          {strings.plan.dateFailed}
        </p>
      )}
    </div>
  );
}

function PointRow({
  item,
  colors,
  onToggle,
  onEdit,
}: {
  item: ListItemDto;
  colors: Map<string, string>;
  onToggle: () => void;
  onEdit: () => void;
}) {
  return (
    // The time stands on the title's line, also when a description or names follow below it.
    <div className={`flex min-h-13 gap-1 px-2 ${item.time ? "items-start py-1" : "items-center"}`}>
      {item.time ? (
        <span className="w-14 shrink-0 py-2.5 pl-3 font-semibold text-mint tabular-nums">{item.time}</span>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={item.isDone}
          aria-label={item.isDone ? strings.lists.markOpen(item.text) : strings.lists.markDone(item.text)}
          onClick={onToggle}
          className="flex size-11 shrink-0 items-center justify-center"
        >
          <span
            className={`flex size-6 items-center justify-center rounded-full border-2 transition ${
              item.isDone ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300"
            }`}
          >
            {item.isDone && (
              <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[3]">
                <path d="M5 10.5l3.5 3.5L15 7" />
              </svg>
            )}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={onEdit}
        aria-label={strings.lists.editItem(item.text)}
        className="min-w-0 flex-1 py-2.5 pr-3 pl-1 text-left"
      >
        {/* Who does it stands to the right of the title when both fit on a line, else below it. */}
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <span className={`max-w-full min-w-0 break-words ${item.isDone ? "text-stone-400 line-through" : ""}`}>{item.text}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-500 empty:hidden">
            {item.responsible.map((name) => (
              <span key={name} className="flex min-w-0 items-center gap-1.5">
                <Avatar name={name} color={colors.get(name) ?? FRIEND_COLOR} size="sm" />
                <span className="min-w-0 break-words">{name}</span>
              </span>
            ))}
            {item.responsible.length === 0 && !item.time && !item.isDone && <span className="italic">{strings.plan.nobody}</span>}
            {item.onShoppingList && !item.isDone && <span className="text-lilac">{strings.plan.onShoppingList}</span>}
          </span>
        </span>
        {item.note && <span className="block text-sm break-words whitespace-pre-line text-stone-600">{item.note}</span>}
      </button>
    </div>
  );
}

/** Friends have no colour of their own. */
const FRIEND_COLOR = "#94a3b8";

/** A point opened for editing: its text, time and who does it. Nothing is saved before "Gem". */
function PointEditor({
  item,
  people,
  colors,
  onSave,
  onCancel,
  onDelete,
  onShopping,
}: {
  item: ListItemDto;
  people: string[];
  colors: Map<string, string>;
  onSave: (point: PlanPoint) => void;
  onCancel: () => void;
  onDelete: () => void;
  onShopping: () => void;
}) {
  const [text, setText] = useState(item.text);
  const [time, setTime] = useState(item.time ?? "");
  const [note, setNote] = useState(item.note ?? "");
  const [responsible, setResponsible] = useState(item.responsible);
  /** Names written here, which stay to be tapped until the point is saved. */
  const [added, setAdded] = useState<string[]>([]);
  const [name, setName] = useState("");
  const choices = [...new Set([...people, ...item.responsible, ...added])];

  /** The written name, spelled as the one already there when it is the same ("casper" is "Casper"). */
  function withName(current: string[]): string[] {
    const typed = cleanName(name);
    if (!typed) return current;
    const known = choices.find((choice) => choice.toLocaleLowerCase("da-DK") === typed.toLocaleLowerCase("da-DK")) ?? typed;
    return current.includes(known) ? current : [...current, known];
  }

  function addName() {
    const next = withName(responsible);
    setAdded((current) => [...current, ...next]);
    setResponsible(next);
    setName("");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // A name written but not added yet counts too.
        onSave({ text: text.trim() || item.text, time: time || null, note: note.trim() || null, responsible: withName(responsible).slice(0, MAX_RESPONSIBLE) });
      }}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      className="space-y-4 bg-[rgba(255,255,255,0.04)] px-5 py-4"
    >
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MAX_ITEM_LENGTH}
        aria-label={strings.plan.text}
        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
      />

      <div>
        <label htmlFor={`note-${item.id}`} className="block text-sm font-medium">
          {strings.plan.note}
        </label>
        <textarea
          id={`note-${item.id}`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={MAX_NOTE_LENGTH}
          rows={2}
          placeholder={strings.plan.notePlaceholder}
          className="mt-1 field-sizing-content w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
        />
      </div>

      <div>
        <label htmlFor={`time-${item.id}`} className="block text-sm font-medium">
          {strings.plan.time}
        </label>
        <div className="mt-1 flex items-center gap-2">
          <input
            id={`time-${item.id}`}
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
          />
          {time && (
            <button type="button" onClick={() => setTime("")} className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100">
              {strings.plan.noTime}
            </button>
          )}
        </div>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">{strings.plan.who}</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {choices.map((choice) => {
            const chosen = responsible.includes(choice);
            return (
              <button
                key={choice}
                type="button"
                aria-pressed={chosen}
                onClick={() => setResponsible(chosen ? responsible.filter((other) => other !== choice) : [...responsible, choice])}
                className={`flex min-h-10 max-w-full items-center gap-2 rounded-full py-1 pr-3.5 pl-1.5 text-sm font-medium ${
                  chosen ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"
                }`}
              >
                <Avatar name={choice} color={colors.get(choice) ?? FRIEND_COLOR} />
                <span className="min-w-0 truncate">{choice}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !name.trim()) return;
              event.preventDefault();
              addName();
            }}
            maxLength={MAX_RESERVER_NAME_LENGTH}
            autoComplete="off"
            placeholder={strings.plan.otherPerson}
            aria-label={strings.plan.otherPerson}
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
          />
          <button
            type="button"
            onClick={addName}
            disabled={!name.trim()}
            className="shrink-0 rounded-xl bg-stone-100 px-4 py-2 text-sm font-medium hover:bg-stone-200 disabled:opacity-50"
          >
            {strings.lists.addButton}
          </button>
        </div>
      </fieldset>

      {!item.time && !item.isDone && (
        <button
          type="button"
          onClick={onShopping}
          disabled={item.onShoppingList}
          className="sky-chip min-h-10 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60"
        >
          {item.onShoppingList ? strings.plan.onShoppingList : strings.plan.toShoppingList}
        </button>
      )}

      <div className="flex items-center gap-2">
        <button type="submit" className="rounded-xl bg-stone-900 px-5 py-2.5 font-medium text-white hover:bg-stone-700">
          {strings.plan.save}
        </button>
        <button type="button" onClick={onCancel} className="rounded-xl px-3 py-2.5 text-stone-600 hover:bg-stone-100">
          {strings.shared.cancel}
        </button>
        <button type="button" onClick={onDelete} className="ml-auto rounded-xl px-3 py-2.5 text-sm text-red-700 hover:bg-red-50">
          {strings.plan.remove}
        </button>
      </div>
    </form>
  );
}
