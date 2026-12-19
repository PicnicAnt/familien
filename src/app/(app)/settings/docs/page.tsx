import { cache, Suspense, type ReactNode } from "react";
import { ListIcon } from "@/components/list-icons";
import { AI_PROMPTS, type AiPrompt } from "@/lib/ai-prompts";
import { getUsageOverview } from "@/lib/ai-usage";
import { AI_FLOWS, OTHER_FLOWS, type AiFlowDoc } from "@/lib/docs";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { SubpageHeader } from "../subpage-header";
import { OpenFromHash } from "./open-from-hash";

const t = strings.settings;
/** One usage query for all the cost lines on the page. */
const usageOnce = cache(getUsageOverview);
const small = new Intl.NumberFormat("da-DK", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumSignificantDigits: 2 });

/** Dokumentation: how the main flows work, above all the ones that ask Claude. Every section folds. */
export default function DocsPage() {
  return (
    <div className="space-y-3">
      <SubpageHeader title={t.docsTitle} intro={t.docsIntro} icon="docs" />
      <OpenFromHash />

      {/* One card, like Indstillinger: the AI features first, marked by the rainbow star. */}
      <div className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      {AI_FLOWS.map((flow) => (
        <AiFlow key={flow.feature} flow={flow} />
      ))}
      {OTHER_FLOWS.map((flow) => (
        <Section key={flow.id} id={flow.id} title={flow.title} icon={OTHER_ICONS[flow.id]}>
          <div className="space-y-2 text-[0.95rem] leading-relaxed text-stone-700">
            {flow.text.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {flow.code && <Code paths={flow.code} />}
        </Section>
      ))}
      </div>
    </div>
  );
}

/** One folded row of the card: icon and title, a note on the right, the content when opened. */
function Section({
  id,
  title,
  icon,
  note,
  dim = false,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  note?: string;
  dim?: boolean;
  children: ReactNode;
}) {
  return (
    <details id={id} name="docs" className={`group scroll-mt-4 ${dim ? "opacity-70" : ""}`}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 select-none hover:bg-stone-100/40 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-stone-600">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-stone-900">{title}</span>
          {note && <span className="block text-xs text-stone-500">{note}</span>}
        </span>
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition group-open:rotate-180">
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="px-5 pt-1 pb-5">{children}</div>
    </details>
  );
}

/** The rainbow star the app's AI buttons carry. */
function AiStar() {
  return (
    <svg viewBox="0 0 20 20" className="ai-icon size-5 fill-current">
      <path d="M10 2l1.8 4.7L16.5 8.5l-4.7 1.8L10 15l-1.8-4.7L3.5 8.5l4.7-1.8zM15.5 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

function Line({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
      {children}
    </svg>
  );
}

/** The other flows' icons: the menu's own where there is one. */
const OTHER_ICONS: Record<string, ReactNode> = {
  timer: (
    <Line>
      <circle cx="12" cy="14" r="7" />
      <path d="M12 14v-3.5M10 3h4M19 7l-1.5 1.5" />
    </Line>
  ),
  tilbud: (
    <Line>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </Line>
  ),
  lister: <ListIcon icon="list" size={20} />,
  kalender: (
    <Line>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Line>
  ),
  himmel: (
    <Line>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Line>
  ),
  forbrug: (
    <Line>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </Line>
  ),
};

function AiFlow({ flow }: { flow: AiFlowDoc }) {
  return (
    <Section id={flow.feature} title={flow.title} icon={<AiStar />} note={flow.notInUse ? t.notInUse : flow.where} dim={flow.notInUse}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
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
      {AI_PROMPTS[flow.feature]?.map((prompt) => (
        <Prompt key={prompt.label ?? flow.feature} prompt={prompt} />
      ))}
      <Code paths={flow.code} />
    </Section>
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

/** The prompt as the code sends it, folded: it is long. */
function Prompt({ prompt }: { prompt: AiPrompt }) {
  return (
    <details name="docs-prompt" className="group/prompt mt-4 rounded-xl bg-stone-100/60 ring-1 ring-stone-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 py-2 text-sm font-medium text-stone-700 select-none [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{prompt.label ? t.promptNamed(prompt.label) : t.prompt}</span>
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition group-open/prompt:rotate-180">
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="space-y-2 px-3.5 pb-3.5">
        <pre className="max-h-96 overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap text-stone-700">{prompt.text}</pre>
        <p className="text-xs text-stone-500">{t.promptSentWith(prompt.sentWith)}</p>
      </div>
    </details>
  );
}

function Code({ paths }: { paths: string }) {
  return <p className="mt-3 font-mono text-[11px] break-words text-stone-500">{paths}</p>;
}
