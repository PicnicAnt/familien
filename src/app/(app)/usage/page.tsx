import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bone, PageSkeleton } from "@/components/skeleton";
import { AI_FEATURES, getDailyFeatureUsage, getDailyUsage, getUsageOverview, type AiFeature } from "@/lib/ai-usage";
import { requireAdmin } from "@/lib/session";
import { strings } from "@/lib/strings";
import { forecastMonth, runsOutOn } from "@/lib/usage-forecast";
import { saveAiBalance } from "./actions";
import { SubpageHeader } from "../settings/subpage-header";
import { UsagePeriod } from "./usage-period";

const usd = new Intl.NumberFormat("da-DK", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const smallUsd = new Intl.NumberFormat("da-DK", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 4 });
const money = (value: number) => (value > 0 && value < 0.01 ? smallUsd : usd).format(value);
const percent = new Intl.NumberFormat("da-DK", { style: "percent", maximumFractionDigits: 0 });
const enteredAt = new Intl.DateTimeFormat("da-DK", {
  timeZone: "Europe/Copenhagen",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const runOutDate = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", timeZone: "UTC" });

const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200";
const SERIES = "#9887ef";

/** Claude usage per feature, this month with a forecast, and what is left of the credit. */
export default function UsagePage() {
  return (
    <Suspense fallback={<UsageLoading />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageLoading() {
  return (
    <PageSkeleton title={strings.usage.title} intro={strings.usage.intro} icon="usage">
      <Bone className="h-40 w-full rounded-2xl" />
      <Bone className="h-80 w-full rounded-2xl" />
      <Bone className="h-56 w-full rounded-2xl" />
    </PageSkeleton>
  );
}

async function UsageContent() {
  await requireAdmin();
  // Today's date and the forecast are worked out per request.
  await connection();
  const [{ features, totalUsd, balance }, { today, daily }, perDayFeature] = await Promise.all([
    getUsageOverview(),
    getDailyUsage(),
    getDailyFeatureUsage(),
  ]);
  const byDay = perDayFeature.map((row) => ({ ...row, label: AI_FEATURES[row.feature as AiFeature] ?? row.feature }));
  const forecast = forecastMonth(daily, today);
  const todayOfMonth = Number(today.slice(8, 10));

  let runsOut: string | null = null;
  if (balance) {
    const date = runsOutOn(balance.leftUsd, forecast.perDay, today);
    if (balance.leftUsd <= 0) runsOut = strings.usage.runsOutNow;
    else if (!date || balance.leftUsd / forecast.perDay > 365) runsOut = strings.usage.runsOutLong;
    else runsOut = strings.usage.runsOut(runOutDate.format(date));
  }

  return (
    <div className="space-y-4">
      <SubpageHeader title={strings.usage.title} intro={strings.usage.intro} icon="usage" />

      {/* What is left: the one hero figure on the page. */}
      <section
        aria-labelledby="usage-left"
        className="relative overflow-hidden rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full opacity-40 blur-3xl"
          style={{ background: `radial-gradient(circle, ${SERIES}, transparent 70%)` }}
        />
        <h2 id="usage-left" className="relative text-sm font-medium text-stone-600">
          {strings.usage.left}
        </h2>
        {balance ? (
          <div className="relative">
            <p className={`mt-1 text-5xl font-semibold tracking-tight ${balance.leftUsd < 1 ? "text-amber-700" : "text-stone-900"}`}>
              {usd.format(balance.leftUsd)}
            </p>
            {runsOut && <p className="mt-2 text-sm font-medium text-stone-800">{runsOut}</p>}
            <p className="mt-1 text-xs text-stone-500">
              {strings.usage.leftDetail(usd.format(balance.enteredUsd), enteredAt.format(balance.setAt), money(balance.usedSinceUsd))}
            </p>
          </div>
        ) : (
          <p className="relative mt-1 text-sm text-stone-600">{strings.usage.noBalance}</p>
        )}

        <details open={!balance} className="group relative mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-stone-700 hover:text-stone-900 [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2 transition group-open:rotate-90" strokeLinecap="round" strokeLinejoin="round">
              <path d="m8 5 5 5-5 5" />
            </svg>
            {strings.usage.updateBalance}
          </summary>
          <form action={saveAiBalance} className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-stone-600">{strings.usage.balanceLabel}</span>
              <input
                name="balance"
                inputMode="decimal"
                required
                placeholder="0,00"
                pattern="\s*\$?\s*\d+([.,]\d{1,2})?\s*"
                className="min-h-11 w-36 rounded-xl border border-stone-300 bg-transparent px-3"
              />
            </label>
            <button type="submit" className="min-h-11 rounded-xl bg-lilac px-4 font-medium text-night hover:bg-lilac/90">
              {strings.usage.save}
            </button>
          </form>
          <p className="mt-2 text-xs text-stone-500">
            {strings.usage.balanceHint}{" "}
            <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noreferrer" className="underline">
              {strings.usage.console}
            </a>
          </p>
        </details>
      </section>

      {/* This month, day by day, with the forecast. */}
      <section className={card} aria-labelledby="usage-month">
        <h2 id="usage-month" className="text-sm font-medium text-stone-600 first-letter:uppercase">
          {strings.usage.monthTitle(forecast.monthLabel)}
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          <Stat label={strings.usage.spent} value={usd.format(forecast.spentThisMonth)} />
          <Stat label={strings.usage.forecast} value={usd.format(forecast.forecastThisMonth)} />
          <Stat
            label={strings.usage.perDay}
            value={usd.format(forecast.perDay)}
            note={forecast.basedOnDays > 0 ? strings.usage.perDayDetail(forecast.basedOnDays) : undefined}
          />
        </dl>
        <div className="mt-4 flex items-center gap-4 text-xs text-stone-500">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: SERIES }} />
            {strings.usage.keyActual}
          </span>
          <span className="flex items-center gap-1.5">
            <svg aria-hidden width="16" height="2">
              <line x1="1" x2="15" y1="1" y2="1" stroke={SERIES} strokeOpacity="0.75" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
            </svg>
            {strings.usage.keyForecast}
          </span>
        </div>
        <div className="mt-2">
          <UsagePeriod month={forecast.month} todayOfMonth={todayOfMonth} byDay={byDay} />
        </div>
      </section>

      {/* Per feature: a share bar under each name. */}
      <section className={card} aria-labelledby="usage-features">
        <h2 id="usage-features" className="text-sm font-medium text-stone-600">
          {strings.usage.perFeature}
        </h2>
        {features.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">{strings.usage.none}</p>
        ) : (
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="py-2 font-medium">{strings.usage.feature}</th>
                <th className="py-2 pl-3 text-right font-medium">{strings.usage.calls}</th>
                <th className="py-2 pl-3 text-right font-medium">{strings.usage.month}</th>
                <th className="py-2 pl-3 text-right font-medium">{strings.usage.total}</th>
              </tr>
            </thead>
            <tbody>
              {features.map((row) => {
                const share = totalUsd > 0 ? row.totalUsd / totalUsd : 0;
                return (
                  <tr key={row.feature} className="border-t border-stone-200">
                    <td className="py-2.5 pr-2">
                      <Link href={`/settings/docs#${row.feature}`} className="block underline decoration-stone-400 underline-offset-2 hover:text-stone-900">
                        {row.label}
                      </Link>
                      <span
                        className="mt-1.5 block h-1 rounded-full bg-[#2a3a62]"
                        role="img"
                        aria-label={strings.usage.share(percent.format(share))}
                      >
                        <span
                          className="block h-1 rounded-full"
                          style={{ width: `${Math.max(share * 100, share > 0 ? 3 : 0)}%`, background: SERIES }}
                        />
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right align-top whitespace-nowrap tabular-nums">{row.calls}</td>
                    <td className="py-2.5 pl-3 text-right align-top whitespace-nowrap tabular-nums">{money(row.monthUsd)}</td>
                    <td className="py-2.5 pl-3 text-right align-top font-medium whitespace-nowrap tabular-nums">{money(row.totalUsd)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-stone-500">{strings.usage.priceNote}</p>
      </section>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl bg-night/40 px-3 py-2.5 ring-1 ring-[rgba(255,255,255,0.06)]">
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold text-stone-900">{value}</dd>
      {note && <dd className="text-[11px] text-stone-500">{note}</dd>}
    </div>
  );
}
