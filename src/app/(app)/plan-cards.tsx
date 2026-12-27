"use client";

import Link from "next/link";
import { Card } from "@/components/card";
import { ListIcon } from "@/components/list-icons";
import { useLiveLists, type PlanPreview } from "@/components/live-lists";
import { formatPlanDate, planCountdown } from "@/lib/plans";
import { strings } from "@/lib/strings";

/** The plans of the next two weeks: how far away they are and what is still to be done. */
export function PlanCards({ initial, today }: { initial: PlanPreview[]; today: string }) {
  const plans = useLiveLists("plans", initial);
  return plans.map((plan) => (
    <Card
      key={plan.id}
      title={plan.name}
      icon={<ListIcon icon={plan.icon} size={20} />}
      action={
        <Link href={`/lists/${plan.id}`} className="shrink-0 text-sm font-medium text-lilac hover:underline">
          {plan.openCount > 0 ? strings.overview.openItems(plan.openCount) : strings.plan.open}
        </Link>
      }
    >
      <Link href={`/lists/${plan.id}`} className="block space-y-2">
        <p className="text-sm">
          <span className="inline-block first-letter:uppercase">{formatPlanDate(plan.eventDate)}</span>
          <span className="font-medium text-mint"> · {planCountdown(plan.eventDate, today)}</span>
        </p>
        {plan.preview.length > 0 && (
          <ul className="space-y-1.5">
            {plan.preview.map((task) => (
              <li key={task.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{task.text}</span>
                <span className="max-w-[45%] shrink-0 truncate text-sm text-stone-500">
                  {task.responsible.join(", ") || strings.plan.nobody}
                </span>
              </li>
            ))}
          </ul>
        )}
        {plan.openCount > plan.preview.length && (
          <p className="text-sm text-stone-500">{strings.overview.more(plan.openCount - plan.preview.length)}</p>
        )}
      </Link>
    </Card>
  ));
}
