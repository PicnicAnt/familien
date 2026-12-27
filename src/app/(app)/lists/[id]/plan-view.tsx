"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Avatar } from "@/components/avatar";
import { Fold } from "@/components/fold";
import { AvatarStack, PeoplePicker } from "@/components/people-picker";
import { useDismiss } from "@/components/use-dismiss";
import { MAX_ITEM_LENGTH, MAX_NOTE_LENGTH, MAX_RESERVER_NAME_LENGTH, newId, splitItemText, type ListItemDto } from "@/lib/list-types";
import { cleanName, FRIEND_COLORS, formatPlanDate, MAX_RESPONSIBLE, planCountdown, splitPlan, splitTime, withFriendColors } from "@/lib/plans";
import { strings } from "@/lib/strings";
import { deleteItem, setItemDone } from "../actions";
import { addPlanItems, setPlanDate, updatePlanItem, type PlanPoint } from "../plan-actions";
import { CopyShareLink } from "./list-share-settings";
import { WishPhotoButton } from "./wish-photo-button";

const POLL_INTERVAL_MS = 5000;

export type PlanMember = { name: string; color: string };

/** Whose points are shown: everyone's, those nobody has taken, or one person's. */
type Filter = { kind: "all" } | { kind: "nobody" } | { kind: "person"; name: string };

/**
 * A plan for an occasion: its day, a programme (points with a time) and tasks, each with who does
 * it. Everything about a point is changed in its place, with a tap on it, and is saved at once. Kept up to date with other phones like the lists.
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
  const [folded, setFolded] = useState({ programme: false, tasks: false });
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
  const familyColors = new Map(members.map((member) => [member.name, member.color]));
  // The family first, then everyone else the plan mentions.
  const others = [...new Set(items.flatMap((item) => item.responsible))].filter((name) => !familyColors.has(name)).sort((a, b) => a.localeCompare(b, "da"));
  const colors = withFriendColors(familyColors, others);
  const people = [...members.map((member) => member.name), ...others];
  const countOf = (name: string) => toDo.filter((item) => item.responsible.includes(name)).length;
  const unassigned = openTasks.filter((item) => item.responsible.length === 0).length;
  const involved = people.filter((name) => countOf(name) > 0 || (filter.kind === "person" && filter.name === name));

  const shown = (item: ListItemDto) =>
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
    // What was just written should be seen.
    setFolded((current) => ({
      programme: current.programme && points.every((point) => point.time === null),
      tasks: current.tasks && points.every((point) => point.time !== null),
    }));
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
    void mutate(
      (current) => current.map((existing) => (existing.id === item.id ? { ...existing, ...point } : existing)),
      () => updatePlanItem(listId, item.id, point),
    );
  }

  function remove(item: ListItemDto) {
    if (!window.confirm(strings.plan.confirmRemove(item.text))) return;
    void mutate(
      (current) => current.filter((existing) => existing.id !== item.id),
      () => deleteItem(listId, item.id),
    );
  }

  const row = (item: ListItemDto) => {
    const change = (changes: Partial<PlanPoint>) =>
      save(item, { text: item.text, time: item.time, note: item.note, responsible: item.responsible, ...changes });
    return (
      <li key={item.id}>
        <PointRow item={item} people={people} colors={colors} onToggle={() => toggle(item)} onChange={change} onDelete={() => remove(item)} />
      </li>
    );
  };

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
        <PlanSection
          title={strings.plan.programme}
          count={shownProgramme.length}
          open={!folded.programme}
          onToggle={() => setFolded((current) => ({ ...current, programme: !current.programme }))}
        >
          {shownProgramme.map(row)}
        </PlanSection>
      )}

      <PlanSection
        title={strings.plan.tasks}
        count={shownTasks.length}
        open={!folded.tasks}
        onToggle={() => setFolded((current) => ({ ...current, tasks: !current.tasks }))}
        empty={shownTasks.length === 0 ? strings.plan.noTasks : undefined}
      >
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

      {/* The family knows its own circles; with others in the plan, everyone in it is named. */}
      {others.length > 0 && (
        <ul aria-label={strings.plan.legend} className="sky-chip flex flex-wrap gap-x-4 gap-y-2 rounded-2xl px-5 py-3 text-sm">
          {people
            .filter((name) => items.some((item) => item.responsible.includes(name)))
            .map((name) => (
              <li key={name} className="flex min-w-0 items-center gap-1.5">
                <Avatar name={name} color={colors.get(name) ?? FRIEND_COLORS[0]} size="sm" />
                <span className="min-w-0 break-words">{name}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

/** A part of the plan under a heading that folds it away; folded, it says how many points it has. */
function PlanSection({
  title,
  count,
  open,
  onToggle,
  empty,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  empty?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-12 w-full items-center gap-2 px-5 text-left font-semibold"
        >
          {title}
          {!open && <span className="text-sm font-medium text-stone-500 tabular-nums">{count}</span>}
          <svg aria-hidden viewBox="0 0 20 20" className={`ml-auto size-4 fill-none stroke-current stroke-2 text-stone-600 transition ${open ? "rotate-180" : ""}`}>
            <path d="M5 7.5l5 5 5-5" />
          </svg>
        </button>
      </h2>
      <Fold open={open}>
        {empty ? (
          <p className="px-5 pt-1 pb-5 text-sm text-stone-500">{empty}</p>
        ) : (
          <ul className="divide-y divide-stone-100 pb-1">{children}</ul>
        )}
      </Fold>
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
  people,
  colors,
  onToggle,
  onChange,
  onDelete,
}: {
  item: ListItemDto;
  people: string[];
  colors: Map<string, string>;
  onToggle: () => void;
  onChange: (changes: Partial<PlanPoint>) => void;
  onDelete: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [settingTime, setSettingTime] = useState(false);
  const [noting, setNoting] = useState(false);

  function rename(text: string) {
    setRenaming(false);
    const title = text.replace(/\s+/g, " ").trim();
    if (title && title !== item.text) onChange({ text: title });
  }

  function describe(text: string) {
    setNoting(false);
    const note = text.trim() || null;
    if (note !== item.note) onChange({ note });
  }

  return (
    // The time stands on the title's line, also when a description follows below it.
    <div className="flex min-h-13 items-start gap-1 px-2 py-1">
      <TypePicker
        text={item.text}
        isProgramme={item.time !== null}
        // What is in the programme has a time, so becoming part of it is choosing one.
        onProgramme={() => setSettingTime(true)}
        onTask={() => onChange({ time: null })}
      />
      {settingTime ? (
        <QuickTime
          time={item.time ?? ""}
          label={strings.plan.editTime(item.text, item.time ?? strings.plan.noTime)}
          onDone={(time) => {
            setSettingTime(false);
            if (time && time !== item.time) onChange({ time });
          }}
        />
      ) : item.time ? (
        <button type="button" onClick={() => setSettingTime(true)} aria-label={strings.plan.editTime(item.text, item.time)} className="w-12 shrink-0 py-2.5 text-left font-semibold text-mint tabular-nums">
          {item.time}
        </button>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={item.isDone}
          aria-label={item.isDone ? strings.lists.markOpen(item.text) : strings.lists.markDone(item.text)}
          onClick={onToggle}
          className="flex min-h-11 w-12 shrink-0 items-center justify-center"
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
      <div className="min-w-0 flex-1 pr-2 pb-2.5 pl-1">
        <div className="flex items-start justify-between gap-3">
          {renaming ? (
            // Exactly as big as the title it stands in for: its frame reaches out into the space around.
            <textarea
              defaultValue={item.text}
              autoFocus
              rows={1}
              maxLength={MAX_ITEM_LENGTH}
              enterKeyHint="done"
              autoComplete="off"
              aria-label={strings.plan.text}
              onFocus={(event) => event.currentTarget.setSelectionRange(item.text.length, item.text.length)}
              onBlur={(event) => rename(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  rename(event.currentTarget.value);
                }
                if (event.key === "Escape") setRenaming(false);
              }}
              className="-mx-[9px] mt-1.5 -mb-1 block field-sizing-content min-w-0 flex-1 resize-none overflow-hidden rounded-lg border border-stone-300 bg-white px-2 py-[3px] text-base break-words"
            />
          ) : (
            <button
              type="button"
              onClick={() => setRenaming(true)}
              aria-label={strings.lists.editItem(item.text)}
              className={`min-w-0 pt-2.5 text-left break-words ${item.isDone ? "text-stone-400 line-through" : ""}`}
            >
              {item.text}
            </button>
          )}
          <div className={`flex shrink-0 ${renaming ? "" : "grow"}`}>
            {/* The bare part of the line is for the description. */}
            <button type="button" onClick={() => setNoting(true)} aria-label={strings.plan.editNote(item.text)} className="grow" />
            {(item.responsible.length > 0 || !item.isDone) && (
              <ResponsiblePicker
                text={item.text}
                people={people}
                responsible={item.responsible}
                colors={colors}
                onChange={(responsible) => onChange({ responsible })}
                className={`flex items-start pt-2.5 pl-1 ${item.isDone ? "opacity-60" : ""}`}
              />
            )}
            <button type="button" onClick={onDelete} aria-label={strings.plan.remove(item.text)} className="-mr-2 flex items-start pt-2.5 pr-2 pl-2.5">
              <svg aria-hidden viewBox="0 0 20 20" strokeLinecap="round" strokeLinejoin="round" className="my-1 size-4 fill-none stroke-current stroke-[1.6] text-stone-500">
                <path d="M3.5 5.5h13M8 5.5V3.3h4v2.2M5.2 5.5l.8 11.2h8l.8-11.2M8.4 8.8v4.8M11.6 8.8v4.8" />
              </svg>
            </button>
          </div>
        </div>
        {item.onShoppingList && !item.isDone && <span className="block text-sm text-lilac">{strings.plan.onShoppingList}</span>}
        {noting ? (
          // As big as the description it stands in for, like the title's.
          <textarea
            defaultValue={item.note ?? ""}
            autoFocus
            rows={1}
            maxLength={MAX_NOTE_LENGTH}
            placeholder={strings.plan.notePlaceholder}
            aria-label={strings.plan.editNote(item.text)}
            onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
            onBlur={(event) => describe(event.currentTarget.value)}
            onKeyDown={(event) => event.key === "Escape" && setNoting(false)}
            className="-mx-[9px] -my-1 block field-sizing-content w-[calc(100%+18px)] resize-none overflow-hidden rounded-lg border border-stone-300 bg-white px-2 py-[3px] text-sm break-words"
          />
        ) : (
          item.note && (
            <button
              type="button"
              onClick={() => setNoting(true)}
              className="block w-full text-left text-sm break-words whitespace-pre-line text-stone-600"
            >
              {item.note}
            </button>
          )
        )}
      </div>
    </div>
  );
}

/** Who does a point: a tap on them opens the same menu as in the meal plan, where others can be written too. */
function ResponsiblePicker({
  text,
  people,
  responsible,
  colors,
  onChange,
  className,
}: {
  text: string;
  people: string[];
  responsible: string[];
  colors: Map<string, string>;
  onChange: (responsible: string[]) => void;
  className: string;
}) {
  /** Names written here stay in the menu, also when they are ticked off again. */
  const [added, setAdded] = useState<string[]>([]);
  const names = [...new Set([...people, ...responsible, ...added])];
  const allColors = withFriendColors(colors, names);
  const persons = names.map((name) => ({ id: name, name, color: allColors.get(name) ?? FRIEND_COLORS[0] }));
  const change = (next: string[]) => onChange(next.slice(0, MAX_RESPONSIBLE));

  return (
    <PeoplePicker
      people={persons}
      chosenIds={responsible}
      onToggle={(name) => change(responsible.includes(name) ? responsible.filter((other) => other !== name) : [...responsible, name])}
      onAdd={(written) => {
        const typed = cleanName(written);
        if (!typed) return;
        // Spelled as the one already there when it is the same ("casper" is "Casper").
        const name = names.find((known) => known.toLocaleLowerCase("da-DK") === typed.toLocaleLowerCase("da-DK")) ?? typed;
        setAdded((current) => [...current, name]);
        if (!responsible.includes(name)) change([...responsible, name]);
      }}
      maxNameLength={MAX_RESERVER_NAME_LENGTH}
      label={strings.plan.choosePeople(text, responsible.join(", ") || strings.plan.nobody)}
      menuLabel={strings.plan.who}
      className={className}
    >
      {() =>
        responsible.length > 0 ? (
          <AvatarStack people={persons.filter((person) => responsible.includes(person.id))} className="py-0.5" />
        ) : (
          <svg aria-hidden viewBox="0 0 20 20" strokeLinecap="round" className="my-0.5 size-5 fill-none stroke-current stroke-[1.5] text-stone-500">
            <path d="M8 9.6a3 3 0 100-6 3 3 0 000 6zM2.6 16.4c.5-2.8 2.6-4.3 5.4-4.3s4.900 1.500 5.400 4.300M15.500 6.500v5M13 9h5" />
          </svg>
        )
      }
    </PeoplePicker>
  );
}

/** What a point is, as an icon: a tap opens a small menu to make it the other. */
function TypePicker({
  text,
  isProgramme,
  onProgramme,
  onTask,
}: {
  text: string;
  isProgramme: boolean;
  onProgramme: () => void;
  onTask: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useDismiss(open, menu, () => setOpen(false));
  const types = [
    { name: strings.plan.typeProgramme, programme: true, choose: onProgramme },
    { name: strings.plan.typeTask, programme: false, choose: onTask },
  ];

  return (
    <div ref={menu} className="relative shrink-0">
      <button
        type="button"
        onClick={(event) => {
          setUp(window.innerHeight - event.currentTarget.getBoundingClientRect().bottom < 210);
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={strings.plan.changeType(text, isProgramme ? strings.plan.typeProgramme : strings.plan.typeTask)}
        className="flex min-h-11 w-8 items-center justify-center"
      >
        <TypeIcon programme={isProgramme} />
      </button>
      {open && (
        <div
          role="group"
          aria-label={strings.plan.type}
          className={`absolute left-0 z-20 min-w-48 rounded-2xl bg-night p-1.5 shadow-xl ring-1 ring-[rgba(255,255,255,0.14)] ${up ? "bottom-full mb-0.5" : "top-full mt-0.5"}`}
        >
          {types.map(({ name, programme, choose }) => (
            <button
              key={name}
              type="button"
              aria-pressed={programme === isProgramme}
              onClick={() => {
                setOpen(false);
                if (programme !== isProgramme) choose();
              }}
              className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm hover:bg-stone-100 ${programme === isProgramme ? "bg-stone-100 font-medium" : ""}`}
            >
              <TypeIcon programme={programme} />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A clock for the programme, a clipboard for a task. */
function TypeIcon({ programme }: { programme: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-4.5 shrink-0 fill-none stroke-current stroke-[1.6] ${programme ? "text-mint" : "text-lilac"}`}
    >
      {programme ? (
        <path d="M10 2.8a7.2 7.2 0 100 14.4 7.2 7.2 0 000-14.4zM10 6v4l2.6 1.8" />
      ) : (
        <path d="M7.5 3.8H5.2v13.4h9.6V3.8h-2.3M7.5 2.6h5v2.6h-5zM7.6 11l1.7 1.7 3.2-3.4" />
      )}
    </svg>
  );
}

/** The time of a point, changed in its place: the device's own clock opens at once. */
function QuickTime({ time, label, onDone }: { time: string; label: string; onDone: (time: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    try {
      input.current?.showPicker();
    } catch {
      // The browser doesn't open it by itself: the field can still be written in.
    }
  }, []);

  return (
    <input
      ref={input}
      type="time"
      defaultValue={time}
      aria-label={label}
      // Android's clock gives one answer, when it is confirmed. Elsewhere it changes with each digit.
      onChange={(event) => {
        if (/Android/.test(navigator.userAgent)) onDone(event.currentTarget.value);
      }}
      onBlur={(event) => onDone(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") onDone(event.currentTarget.value);
        if (event.key === "Escape") onDone(time);
      }}
      className="mt-1.5 -mr-[3px] -ml-[5px] h-8 w-14 shrink-0 rounded-lg border border-stone-300 bg-white px-1 text-base font-semibold text-mint tabular-nums [&::-webkit-calendar-picker-indicator]:hidden"
    />
  );
}

