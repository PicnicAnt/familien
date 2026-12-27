import { cache, Suspense, type ReactNode } from "react";
import { ListIcon } from "@/components/list-icons";
import { AI_PROMPTS, type AiPrompt } from "@/lib/ai-prompts";
import { getUsageOverview } from "@/lib/ai-usage";
import Link from "next/link";
import { AI_FLOWS, OTHER_FLOWS, SITEMAP, type AiFlowDoc, type SitemapPage } from "@/lib/docs";
import {
  DEPENDENCY_COUNTS,
  DEPENDENCY_NAMES,
  PACKAGE_GROUPS,
  packageVersion,
  SERVICE_GROUPS,
  UNDESCRIBED_PACKAGES,
  type PackageDoc,
  type ServiceDoc,
} from "@/lib/docs-dependencies";
import { ALL_TABLES, DATA_MODEL, describeTable } from "@/lib/docs-data-model";
import { requireUser } from "@/lib/session";
import { BEAUFORT_FROM, windColor } from "@/lib/sky";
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
          {flow.id === "himmel" && <BeaufortScale />}
          {flow.uses && <Uses ids={flow.uses} />}
        </Section>
      ))}
      <Section
        id="afhaengigheder"
        title={t.dependenciesTitle}
        icon={OTHER_ICONS.afhaengigheder}
        note={t.dependenciesNote(DEPENDENCY_COUNTS.services)}
      >
        <Services />
      </Section>
      <Section id="pakker" title={t.packagesTitle} icon={OTHER_ICONS.pakker} note={t.packagesNote(DEPENDENCY_COUNTS.packages)}>
        <Packages />
      </Section>
      <Section id="sitemap" title={t.sitemapTitle} icon={OTHER_ICONS.sitemap} note={t.sitemapNote}>
        <p className="text-[0.95rem] leading-relaxed text-stone-700">{t.sitemapIntro}</p>
        <Sitemap pages={SITEMAP} />
      </Section>
      <Section id="datamodel" title={t.dataModelTitle} icon={OTHER_ICONS.datamodel} note={t.dataModelNote(ALL_TABLES.length)}>
        <DataModel />
      </Section>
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
    // The browser opens it by itself for a link to something inside, before React has started.
    <details suppressHydrationWarning id={id} name="docs" className={`group scroll-mt-4 ${dim ? "opacity-70" : ""}`}>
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
  login: (
    <Line>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M16 7l3 3" />
    </Line>
  ),
  drift: (
    <Line>
      <path d="M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 10.5a3.8 3.8 0 01-.5 7.5M12 20v-8M9 15l3-3 3 3" />
    </Line>
  ),
  pakker: (
    <Line>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />
    </Line>
  ),
  afhaengigheder: (
    <Line>
      <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4" />
    </Line>
  ),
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
  skema: (
    <Line>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Line>
  ),
  sitemap: (
    <Line>
      <rect x="9" y="3" width="6" height="5" rx="1" />
      <rect x="3" y="16" width="6" height="5" rx="1" />
      <rect x="15" y="16" width="6" height="5" rx="1" />
      <path d="M12 8v4M6 16v-4h12v4" />
    </Line>
  ),
  datamodel: (
    <Line>
      <ellipse cx="12" cy="5.5" rx="7.5" ry="2.5" />
      <path d="M4.5 5.5v13c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-13M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5" />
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
      <Uses ids={["claude", ...(flow.uses ?? [])]} />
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

const windFormat = new Intl.NumberFormat("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Every step of the wind's strength, with its name (as beside the temperature), its colour in the graphs, its wind and what it looks like outside. */
function BeaufortScale() {
  const { beaufort, beaufortSigns, beaufortTitle, beaufortIntro, beaufortRange } = strings.sky;
  return (
    <section className="mt-5">
      <h3 className="font-semibold text-stone-900">{beaufortTitle}</h3>
      <p className="text-sm text-stone-600">{beaufortIntro}</p>
      <ol className="mt-2 divide-y divide-stone-200/70">
        {beaufort.map((name, step) => {
          // Step 0 is all the wind below the first limit; the last step has no upper one.
          const from = step === 0 ? 0 : BEAUFORT_FROM[step - 1];
          const next = BEAUFORT_FROM[step];
          const range =
            step === 0
              ? beaufortRange(null, windFormat.format(next))
              : beaufortRange(windFormat.format(from), next === undefined ? null : windFormat.format(next - 0.1));
          return (
            <li key={name} className="flex items-center gap-3 py-2">
              <span className="w-5 shrink-0 text-right text-sm font-semibold text-stone-500 tabular-nums">{step}</span>
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: windColor(from) }} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold text-stone-900">{name}</span>
                  <span className="text-xs whitespace-nowrap text-stone-500">{range}</span>
                </span>
                <span className="block text-sm leading-snug text-stone-600">{beaufortSigns[step]}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Links to other parts of the page, as small chips after a label. */
function Chips({ label, links }: { label: string; links: { id: string; text: string }[] }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-stone-500">{label}</span>
      {links.map((link) => (
        <a key={link.id} href={`#${link.id}`} className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-lilac hover:underline">
          {link.text}
        </a>
      ))}
    </div>
  );
}

/** The services and packages a part of the app needs. */
function Uses({ ids }: { ids: string[] }) {
  return <Chips label={t.uses} links={ids.map((id) => ({ id, text: DEPENDENCY_NAMES.get(id) ?? id }))} />;
}

/** The parts of the app that name the dependency in `uses`; those not in use are left out. */
function UsedBy({ id, everywhere }: { id: string; everywhere?: string }) {
  if (everywhere) {
    return (
      <p className="mt-3 text-xs text-stone-500">
        {t.usedBy} <span className="font-medium text-stone-700">{everywhere}</span>
      </p>
    );
  }
  const links = [
    ...AI_FLOWS.filter((flow) => !flow.notInUse && (id === "claude" || flow.uses?.some((used) => used === id))).map((flow) => ({
      id: flow.feature as string,
      text: flow.title,
    })),
    ...OTHER_FLOWS.filter((flow) => flow.uses?.some((used) => used === id)).map((flow) => ({ id: flow.id, text: flow.title })),
  ];
  return links.length > 0 ? <Chips label={t.usedBy} links={links} /> : null;
}

/** Every outside service, each with links to the parts that use it. */
function Services() {
  return (
    <div className="space-y-5">
      <p className="text-[0.95rem] leading-relaxed text-stone-700">{t.dependenciesIntro}</p>
      {SERVICE_GROUPS.map(({ group, services }) => (
        <section key={group} className="space-y-3">
          <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{group}</h3>
          {services.map((service: ServiceDoc) => (
            <div key={service.id} id={service.id} className="scroll-mt-4 rounded-xl bg-stone-100/60 p-3.5 ring-1 ring-stone-200">
              {service.url ? (
                <a href={service.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-lilac hover:underline">
                  {service.name}
                </a>
              ) : (
                <p className="font-semibold text-stone-900">{service.name}</p>
              )}
              <p className="mt-0.5 text-sm leading-snug text-stone-700">{service.text}</p>
              <dl className="mt-2.5 space-y-1.5 text-sm leading-snug">
                {[
                  [t.dependencySends, service.sends],
                  [t.dependencyAccess, service.access],
                  [t.dependencyDown, service.down],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-stone-500">{label}</dt>
                    <dd className="text-stone-800">{value}</dd>
                  </div>
                ))}
              </dl>
              <UsedBy id={service.id} everywhere={service.everywhere} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Every npm package, each with links to the parts that use it. */
function Packages() {
  return (
    <div className="space-y-5">
      <p className="text-[0.95rem] leading-relaxed text-stone-700">{t.packagesIntro}</p>
      {UNDESCRIBED_PACKAGES.length > 0 && (
        <p className="text-sm text-amber-600">{t.packagesMissing(UNDESCRIBED_PACKAGES.join(", "))}</p>
      )}
      {PACKAGE_GROUPS.map(({ group, packages }) => (
        <section key={group}>
          <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{group}</h3>
          <ul className="mt-1 divide-y divide-stone-200/70">
            {packages.map((entry: PackageDoc) => (
              <li key={entry.id} id={entry.id} className="scroll-mt-4 py-3">
                <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-xs">
                  {entry.names.map((name) => (
                    <span key={name} className="text-stone-500">
                      <span className="font-semibold text-stone-900">{name}</span> {packageVersion(name)}
                    </span>
                  ))}
                </p>
                <p className="mt-1 text-sm leading-snug text-stone-600">{entry.text}</p>
                <UsedBy id={entry.id} everywhere={entry.everywhere} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The pages as a tree: each one under the page it is reached from. */
function Sitemap({ pages, nested = false }: { pages: SitemapPage[]; nested?: boolean }) {
  return (
    <ul className={nested ? "mt-2 space-y-2 border-l-2 border-stone-200 pl-3" : "mt-4 space-y-3"}>
      {pages.map((page) => (
        <li key={page.path}>
          <p className="flex flex-wrap items-baseline gap-x-2">
            {/* A page without a varying part can be opened from here. */}
            {page.path.includes("[") || page.path.includes("…") ? (
              <span className="font-semibold text-stone-900">{page.title}</span>
            ) : (
              <Link href={page.path} className="font-semibold text-lilac hover:underline">
                {page.title}
              </Link>
            )}
            <code className="font-mono text-xs text-stone-500">{page.path}</code>
          </p>
          <p className="text-sm leading-snug text-stone-600">{page.text}</p>
          {page.children && <Sitemap pages={page.children} nested />}
        </li>
      ))}
    </ul>
  );
}

/** The database's tables by area, each with its columns as the schema has them. */
function DataModel() {
  const described = new Set(DATA_MODEL.flatMap((group) => group.tables.map((entry) => entry.table)));
  const missing = ALL_TABLES.filter((table) => !described.has(table)).map((table) => describeTable(table).name);
  return (
    <div className="space-y-5">
      <p className="text-[0.95rem] leading-relaxed text-stone-700">{t.dataModelIntro}</p>
      {missing.length > 0 && <p className="text-sm text-amber-600">{t.dataModelMissing(missing.join(", "))}</p>}
      {DATA_MODEL.map((group) => (
        <section key={group.group} className="space-y-3">
          <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{group.group}</h3>
          {group.tables.map((entry) => {
            const table = describeTable(entry.table);
            return (
              <div key={table.name} className="rounded-xl bg-stone-100/60 p-3.5 ring-1 ring-stone-200">
                <p className="font-mono text-sm font-semibold text-stone-900">{table.name}</p>
                <p className="mt-0.5 text-sm leading-snug text-stone-600">{entry.text}</p>
                <ul className="mt-2.5 divide-y divide-stone-200/70 font-mono text-xs">
                  {table.columns.map((column) => (
                    <li key={column.name} className="flex flex-wrap items-baseline gap-x-2 py-1">
                      <span className="text-stone-800">
                        {column.key && <span aria-label="primærnøgle">🔑 </span>}
                        {column.name}
                        {column.nullable && <span className="text-stone-500">?</span>}
                      </span>
                      <span className="text-stone-500">{column.type}</span>
                      {column.references && <span className="text-lilac">→ {column.references}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
