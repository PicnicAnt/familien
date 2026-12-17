import Link from "next/link";
import type { ReactNode } from "react";
import { strings } from "@/lib/strings";

const t = strings.settings;

/** Indstillinger: the way to the app's own pages (usage, what's new, how it works). */
export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 text-sm text-stone-800">{t.intro}</p>
      </div>
      <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        <Entry href="/usage" title={strings.usage.title} detail={t.usageDetail} icon={<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />} />
        <Entry
          href="/settings/releases"
          title={t.releasesTitle}
          detail={t.releasesDetail}
          icon={<path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z" />}
        />
        <Entry
          href="/settings/docs"
          title={t.docsTitle}
          detail={t.docsDetail}
          icon={<path d="M4 4h10l6 6v10H4zM14 4v6h6M8 13h8M8 17h6" />}
        />
      </ul>
    </div>
  );
}

function Entry({ href, title, detail, icon }: { href: string; title: string; detail: string; icon: ReactNode }) {
  return (
    <li>
      {/* The same row as a section on Dokumentation: small icon, title, note. */}
      <Link href={href} className="flex min-h-14 items-center gap-3 px-5 py-3 hover:bg-stone-100/40">
        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-stone-600">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {icon}
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-stone-900">{title}</span>
          <span className="block text-xs text-stone-500">{detail}</span>
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-4 shrink-0 text-stone-500">
          <path d="M9 18l6-6-6-6" />
        </svg>
      </Link>
    </li>
  );
}
