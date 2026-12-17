"use client";

import { useState } from "react";
import type { MonthPoint } from "@/lib/usage-forecast";
import { strings } from "@/lib/strings";
import { UsageChart, type Period } from "./usage-chart";

const SERIES = "#9887ef";
const usd = (value: number) =>
  new Intl.NumberFormat("da-DK", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
  }).format(value);
const dateLabel = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "short", timeZone: "UTC" });

export type DayFeature = { day: string; feature: string; label: string; calls: number; usd: number };

/**
 * The month chart, and when a period is marked on it, what that period cost in all and per
 * feature.
 */
export function UsagePeriod({
  month,
  todayOfMonth,
  byDay,
}: {
  month: MonthPoint[];
  todayOfMonth: number;
  byDay: DayFeature[];
}) {
  const [period, setPeriod] = useState<Period | null>(null);
  const t = strings.usage;

  let summary = null;
  if (period) {
    const from = month[period[0]].day;
    const to = month[period[1]].day;
    const rows = new Map<string, { label: string; calls: number; usd: number }>();
    for (const row of byDay) {
      if (row.day < from || row.day > to) continue;
      const current = rows.get(row.feature) ?? { label: row.label, calls: 0, usd: 0 };
      current.calls += row.calls;
      current.usd += row.usd;
      rows.set(row.feature, current);
    }
    const features = [...rows.values()].sort((a, b) => b.usd - a.usd);
    const total = features.reduce((sum, row) => sum + row.usd, 0);
    const days = period[1] - period[0] + 1;
    const label = (day: string) => dateLabel.format(new Date(`${day}T00:00:00Z`));
    summary = (
      <section aria-label={t.periodLabel} className="mt-4 rounded-xl bg-night/40 p-4 ring-1 ring-[rgba(255,255,255,0.06)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xs text-stone-500">{t.periodTitle(label(from), label(to))}</h3>
            <p className="mt-0.5 text-lg font-semibold text-stone-900 tabular-nums">{usd(total)}</p>
            <p className="text-[11px] text-stone-500">{t.periodPerDay(usd(total / days), days)}</p>
          </div>
          <button
            type="button"
            onClick={() => setPeriod(null)}
            className="shrink-0 rounded-lg px-2 py-1 text-xs text-stone-500 underline hover:text-stone-900"
          >
            {t.periodClear}
          </button>
        </div>
        {features.length === 0 ? (
          <p className="mt-2 text-sm text-stone-500">{t.periodNone}</p>
        ) : (
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="py-1.5 font-medium">{t.feature}</th>
                <th className="py-1.5 pl-3 text-right font-medium">{t.calls}</th>
                <th className="py-1.5 pl-3 text-right font-medium">{t.periodTotal}</th>
              </tr>
            </thead>
            <tbody>
              {features.map((row) => {
                const share = total > 0 ? row.usd / total : 0;
                return (
                  <tr key={row.label} className="border-t border-stone-200">
                    <td className="py-2 pr-2">
                      <span className="block">{row.label}</span>
                      <span className="mt-1.5 block h-1 rounded-full bg-[#2a3a62]" aria-hidden>
                        <span
                          className="block h-1 rounded-full"
                          style={{ width: `${Math.max(share * 100, share > 0 ? 3 : 0)}%`, background: SERIES }}
                        />
                      </span>
                    </td>
                    <td className="py-2 pl-3 text-right align-top tabular-nums">{row.calls}</td>
                    <td className="py-2 pl-3 text-right align-top font-medium whitespace-nowrap tabular-nums">{usd(row.usd)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    );
  }

  return (
    <>
      <UsageChart month={month} todayOfMonth={todayOfMonth} period={period} onPeriod={setPeriod} />
      {summary ?? <p className="mt-2 text-xs text-stone-500">{t.periodHint}</p>}
    </>
  );
}
