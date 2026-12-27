"use client";

import { useOptimistic, useState, useTransition } from "react";
import { TypeIcon } from "@/components/plan-type-icon";
import { MAX_RESERVER_NAME_LENGTH } from "@/lib/list-types";
import { formatPlanDate, planCountdown, splitPlan } from "@/lib/plans";
import type { PublicItem } from "@/lib/shared-lists";
import { strings } from "@/lib/strings";
import { giveBackTask, takeTask } from "./actions";
import { saveName, savedName } from "./visitor-name";

/** A shared plan: the day, the programme and the tasks. A task nobody has can be taken under a name. */
export function SharedPlanView({
  token,
  name,
  eventDate,
  today,
  items,
}: {
  token: string;
  name: string;
  eventDate: string | null;
  today: string;
  items: PublicItem[];
}) {
  // Shows at once; if it can't be saved, it goes back by itself.
  const [shownItems, showTaken] = useOptimistic(items, (current, change: { id: string; name: string | null }) =>
    current.map((item) =>
      item.id === change.id ? { ...item, responsible: change.name ? [change.name] : [], takenByMe: change.name !== null } : item,
    ),
  );
  const { programme, under, openTasks, doneTasks } = splitPlan(shownItems);
  const [takingId, setTakingId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();

  function run(change: { id: string; name: string | null }, action: () => Promise<{ ok: boolean }>) {
    setFailed(false);
    setTakingId(null);
    startTransition(async () => {
      showTaken(change);
      const result = await action().catch(() => ({ ok: false }));
      setFailed(!result.ok);
    });
  }

  function take(item: PublicItem, formData: FormData) {
    const visitor = String(formData.get("name") ?? "").trim();
    if (!visitor) return;
    saveName(visitor);
    run({ id: item.id, name: visitor }, () => takeTask(token, item.id, visitor));
  }

  /** A task, with a button to take it when nobody has. */
  const openTask = (item: PublicItem, nested = false) => (
    <>
      <div className={`flex items-center justify-between gap-2 ${nested ? "min-h-7" : "min-h-10"}`}>
        <span className="min-w-0 flex-1">
          <TitleAndNames text={item.text} names={item.responsible} nested={nested} />
          <Note note={item.note} nested={nested} />
        </span>
        {item.takenByMe ? (
          <button
            type="button"
            onClick={() => run({ id: item.id, name: null }, () => giveBackTask(token, item.id))}
            aria-label={strings.plan.giveBack(item.text)}
            className="min-h-10 shrink-0 rounded-lg px-2 text-sm text-stone-500 underline hover:text-stone-900"
          >
            {strings.shared.undo}
          </button>
        ) : (
          item.responsible.length === 0 &&
          takingId !== item.id && (
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setTakingId(item.id);
              }}
              aria-label={strings.plan.takeTask(item.text)}
              className={`shrink-0 rounded-xl bg-stone-900 px-3 font-medium text-white hover:bg-stone-700 ${nested ? "py-1.5 text-xs" : "py-2 text-sm"}`}
            >
              {strings.plan.take}
            </button>
          )
        )}
      </div>
      {takingId === item.id && item.responsible.length === 0 && (
        <form action={(formData) => take(item, formData)} className="mt-2 flex flex-wrap gap-2">
          <input
            name="name"
            required
            autoFocus
            maxLength={MAX_RESERVER_NAME_LENGTH}
            defaultValue={savedName()}
            placeholder={strings.shared.yourName}
            aria-label={strings.shared.yourName}
            autoComplete="name"
            className="min-w-0 flex-1 basis-40 rounded-xl border border-stone-300 bg-white px-3 py-2 text-base"
          />
          <button type="submit" className="rounded-xl bg-stone-900 px-4 py-2 font-medium text-white">
            {strings.plan.take}
          </button>
          <button
            type="button"
            onClick={() => setTakingId(null)}
            className="rounded-xl px-3 py-2 text-stone-600 hover:bg-stone-100"
          >
            {strings.shared.cancel}
          </button>
        </form>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
        {eventDate && (
          <p className="font-medium">
            <span className="inline-block first-letter:uppercase">{formatPlanDate(eventDate)}</span>
            <span className="text-mint"> · {planCountdown(eventDate, today)}</span>
          </p>
        )}
        <p className="text-sm text-stone-500">{strings.plan.sharedIntro}</p>
      </div>

      {failed && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {strings.plan.takeFailed}
        </p>
      )}

      {programme.length > 0 && (
        <section className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
          <h2 className="px-5 pt-4 pb-1 font-semibold">{strings.plan.programme}</h2>
          <ul className="divide-y divide-stone-100 pb-1">
            {programme.map((item) => (
              <li key={item.id} className="flex gap-3 px-5 py-3">
                <span className="w-12 shrink-0 font-semibold text-mint tabular-nums">{item.time}</span>
                <div className="min-w-0 flex-1">
                  <TitleAndNames text={item.text} names={item.responsible} />
                  <Note note={item.note} />
                  {under.get(item.id)!.length > 0 && (
                    <ul aria-label={strings.plan.tasksFor(item.text)} className="mt-1 space-y-1 text-sm">
                      {under.get(item.id)!.map((task) => (
                        <li key={task.id}>
                          {task.isDone ? (
                            <>
                              <TitleAndNames text={task.text} names={task.responsible} done nested />
                              <Note note={task.note} nested />
                            </>
                          ) : (
                            openTask(task, true)
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        <h2 className="px-5 pt-4 pb-1 font-semibold">{strings.plan.tasks}</h2>
        {openTasks.length === 0 ? (
          <p className="px-5 pt-1 pb-5 text-sm text-stone-500">{strings.plan.noTasks}</p>
        ) : (
          <ul className="divide-y divide-stone-100 pb-1">
            {openTasks.map((item) => (
              <li key={item.id} className="px-5 py-3">
                {openTask(item)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {doneTasks.length > 0 && (
        <section className="rounded-2xl bg-white/60 ring-1 ring-stone-200">
          <h2 className="px-5 py-3 text-sm font-medium text-stone-600">
            {strings.shared.done} ({doneTasks.length})
          </h2>
          <ul className="divide-y divide-stone-100 border-t border-stone-100">
            {doneTasks.map((item) => (
              <li key={item.id} className="px-5 py-3">
                <TitleAndNames text={item.text} names={item.responsible} done />
                <Note note={item.note} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Who does it always stands to the right; a title without room for itself wraps. A nested task has its icon in front, left of the text's edge. */
function TitleAndNames({ text, names, done = false, nested = false }: { text: string; names: string[]; done?: boolean; nested?: boolean }) {
  return (
    <span className="relative flex items-baseline justify-between gap-x-3">
      {nested && (
        <span className={`absolute top-0.5 -left-6 ${done ? "opacity-60" : ""}`}>
          <TypeIcon programme={false} className="size-4" />
        </span>
      )}
      <span className={`min-w-0 break-words ${done ? "text-stone-400 line-through" : ""}`}>{text}</span>
      {names.length > 0 && <span className={`max-w-1/2 shrink-0 text-right break-words text-lilac ${nested ? "text-xs" : "text-sm"}`}>{names.join(", ")}</span>}
    </span>
  );
}

function Note({ note, nested = false }: { note: string | null; nested?: boolean }) {
  if (!note) return null;
  return <span className={`block break-words whitespace-pre-line text-stone-600 ${nested ? "text-xs" : "text-sm"}`}>{note}</span>;
}
