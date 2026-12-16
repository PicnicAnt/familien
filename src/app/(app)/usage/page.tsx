import { Suspense } from "react";
import { Bone, PageSkeleton } from "@/components/skeleton";
import { getUsageOverview } from "@/lib/ai-usage";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { saveAiBalance } from "./actions";

const usd = new Intl.NumberFormat("da-DK", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const smallUsd = new Intl.NumberFormat("da-DK", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 4 });
const money = (value: number) => (value > 0 && value < 0.01 ? smallUsd : usd).format(value);
const dateFormat = new Intl.DateTimeFormat("da-DK", {
  timeZone: "Europe/Copenhagen",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200";

/** Claude usage per feature, and what is left of the credit. */
export default function UsagePage() {
  return (
    <Suspense fallback={<UsageLoading />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageLoading() {
  return (
    <PageSkeleton title={strings.usage.title} intro={strings.usage.intro}>
      <Bone className="h-36 w-full rounded-2xl" />
      <Bone className="h-72 w-full rounded-2xl" />
    </PageSkeleton>
  );
}

async function UsageContent() {
  await requireUser();
  const { features, monthUsd, totalUsd, balance } = await getUsageOverview();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{strings.usage.title}</h1>
        <p className="text-sm text-stone-800">{strings.usage.intro}</p>
      </div>

      <section className={card} aria-labelledby="usage-left">
        <h2 id="usage-left" className="text-sm font-medium text-stone-600">
          {strings.usage.left}
        </h2>
        {balance ? (
          <>
            <p className={`mt-1 text-3xl font-semibold ${balance.leftUsd < 1 ? "text-amber-700" : ""}`}>
              {usd.format(balance.leftUsd)}
            </p>
            <p className="mt-1 text-sm text-stone-600">
              {strings.usage.leftDetail(usd.format(balance.enteredUsd), dateFormat.format(balance.setAt), money(balance.usedSinceUsd))}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-stone-600">{strings.usage.noBalance}</p>
        )}
        <form action={saveAiBalance} className="mt-4 flex flex-wrap items-end gap-2">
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
          <button type="submit" className="min-h-11 rounded-xl bg-lilac px-4 font-medium text-night">
            {strings.usage.save}
          </button>
        </form>
        <p className="mt-2 text-xs text-stone-500">
          {strings.usage.balanceHint}{" "}
          <a
            href="https://platform.claude.com/settings/billing"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {strings.usage.console}
          </a>
        </p>
      </section>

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
              {features.map((row) => (
                <tr key={row.feature} className="border-t border-stone-200">
                  <td className="py-2 pr-2">{row.label}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{row.calls}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{money(row.monthUsd)}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{money(row.totalUsd)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-stone-300 font-semibold">
                <td className="py-2">{strings.usage.sum}</td>
                <td />
                <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{money(monthUsd)}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{money(totalUsd)}</td>
              </tr>
            </tfoot>
          </table>
        )}
        <p className="mt-3 text-xs text-stone-500">{strings.usage.priceNote}</p>
      </section>
    </div>
  );
}
