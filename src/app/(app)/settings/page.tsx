import { PageIcon, PageTitle, type PageIconName } from "@/components/page-icons";
import Link from "next/link";
import { strings } from "@/lib/strings";

const t = strings.settings;

/** Indstillinger: the way to the app's own pages (usage, what's new, how it works). */
export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <PageTitle icon="settings">{t.title}</PageTitle>
        <p className="mt-1 text-sm text-stone-800">{t.intro}</p>
      </div>
      <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        <Entry href="/usage" title={strings.usage.title} detail={t.usageDetail} icon="usage" />
        <Entry
          href="/settings/releases"
          title={t.releasesTitle}
          detail={t.releasesDetail}
          icon="releases"
        />
        <Entry href="/settings/access" title={t.accessTitle} detail={t.accessDetail} icon="access" />
        <Entry
          href="/settings/docs"
          title={t.docsTitle}
          detail={t.docsDetail}
          icon="docs"
        />
      </ul>
    </div>
  );
}

function Entry({ href, title, detail, icon }: { href: string; title: string; detail: string; icon: PageIconName }) {
  return (
    <li>
      {/* The same row as a section on Dokumentation: small icon, title, note. */}
      <Link href={href} className="flex min-h-14 items-center gap-3 px-5 py-3 hover:bg-stone-100/40">
        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-stone-600">
          <PageIcon page={icon} size={20} />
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
