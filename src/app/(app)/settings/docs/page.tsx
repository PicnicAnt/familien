import { cache, Suspense } from "react";
import { getUsageOverview } from "@/lib/ai-usage";
import { AI_FLOWS, OTHER_FLOWS, type AiFlowDoc } from "@/lib/docs";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { SubpageHeader } from "../subpage-header";

const t = strings.settings;
/** One usage query for all the cost lines on the page. */
const usageOnce = cache(getUsageOverview);
const card = "scroll-mt-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200";
const small = new Intl.NumberFormat("da-DK", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumSignificantDigits: 2 });

/** Dokumentation: how the main flows work, above all the ones that ask Claude. */
export default function DocsPage() {
  return (
    <div className="space-y-4">
      <SubpageHeader title={t.docsTitle} intro={t.docsIntro} />

      <nav aria-label={t.contents} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <h2 className="text-sm font-medium text-stone-600">{t.aiFeatures}</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {AI_FLOWS.filter((flow) => !flow.notInUse).map((flow) => (
            <li key={flow.feature}>
              <a href={`#${flow.feature}`} className="inline-flex min-h-9 items-center rounded-full bg-night/40 px-3 text-sm text-stone-800 ring-1 ring-[rgba(255,255,255,0.08)] hover:bg-night/70">
                {flow.title}
              </a>
            </li>
          ))}
        </ul>
        <h2 className="mt-4 text-sm font-medium text-stone-600">{t.otherFlows}</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {OTHER_FLOWS.map((flow) => (
            <li key={flow.id}>
              <a href={`#${flow.id}`} className="inline-flex min-h-9 items-center rounded-full bg-night/40 px-3 text-sm text-stone-800 ring-1 ring-[rgba(255,255,255,0.08)] hover:bg-night/70">
                {flow.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <h2 className="pt-2 text-lg font-semibold tracking-tight">{t.aiFeatures}</h2>
      {AI_FLOWS.map((flow) => (
        <AiFlow key={flow.feature} flow={flow} />
      ))}

      <h2 className="pt-2 text-lg font-semibold tracking-tight">{t.otherFlows}</h2>
      {OTHER_FLOWS.map((flow) => (
        <section key={flow.id} id={flow.id} aria-labelledby={`${flow.id}-title`} className={card}>
          <h3 id={`${flow.id}-title`} className="font-semibold text-stone-900">
            {flow.title}
          </h3>
          <div className="mt-2 space-y-2 text-[0.95rem] leading-relaxed text-stone-700">
            {flow.text.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {flow.code && <Code paths={flow.code} />}
        </section>
      ))}
    </div>
  );
}

function AiFlow({ flow }: { flow: AiFlowDoc }) {
  return (
    <section id={flow.feature} aria-labelledby={`${flow.feature}-title`} className={`${card} ${flow.notInUse ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={`${flow.feature}-title`} className="font-semibold text-stone-900">
          {flow.title}
        </h3>
        <span className="text-xs text-stone-500">{flow.notInUse ? t.notInUse : flow.where}</span>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-stone-500">{t.trigger}</dt>
        <dd className="text-stone-800">{flow.trigger}</dd>
        <dt className="text-stone-500">{t.model}</dt>
        <dd className="text-stone-800">{flow.model}</dd>
        {flow.tools && (
          <>
            <dt className="text-stone-500">{t.tools}</dt>
            <dd className="text-stone-800">{flow.tools}</dd>
          </>
        )}
        {flow.saved && (
          <>
            <dt className="text-stone-500">{t.saved}</dt>
            <dd className="text-stone-800">{flow.saved}</dd>
          </>
        )}
        <dt className="text-stone-500">{t.cost}</dt>
        <dd className="text-stone-800">
          <Suspense fallback="…">
            <AverageCost feature={flow.feature} />
          </Suspense>
        </dd>
      </dl>
      <ol className="mt-4 space-y-2.5">
        {flow.steps.map((step, index) => (
          <li key={step} className="flex gap-3 text-[0.95rem] leading-relaxed text-stone-700">
            <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-600">
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
      <Code paths={flow.code} />
    </section>
  );
}

/** What a call to the feature has cost on average so far, from the usage log. */
async function AverageCost({ feature }: { feature: string }) {
  await requireUser();
  const { features } = await usageOnce();
  const row = features.find((entry) => entry.feature === feature);
  if (!row || row.calls === 0) return <>{t.costNone}</>;
  return <>{t.costSoFar(small.format(row.totalUsd / row.calls), row.calls)}</>;
}

function Code({ paths }: { paths: string }) {
  return <p className="mt-3 font-mono text-[11px] break-words text-stone-500">{paths}</p>;
}
