import { RELEASE_NOTES } from "@/lib/release-notes";
import { strings } from "@/lib/strings";
import { SubpageHeader } from "../subpage-header";

const dateLabel = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Release notes: what is new, newest first. Each day folds; the newest is open, the rest show their keywords. */
export default function ReleasesPage() {
  return (
    <div className="space-y-3">
      <SubpageHeader title={strings.settings.releasesTitle} intro={strings.settings.releasesIntro} icon="releases" />
      {/* One card with a row per day, like Dokumentation. */}
      <div className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      {RELEASE_NOTES.map((note, index) => (
        <details
          key={note.date}
          open={index === 0}
          // One day open at a time.
          name="releases"
          className="group"
        >
          <summary className="flex min-h-14 cursor-pointer list-none items-start gap-3 px-5 py-3 select-none hover:bg-stone-100/40 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-stone-900 first-letter:uppercase">
                <time dateTime={note.date}>{dateLabel.format(new Date(`${note.date}T00:00:00Z`))}</time>
              </span>
              {/* Only while folded: the items say it all when open. */}
              <span className="block text-xs text-stone-500 group-open:hidden">{note.summary}</span>
            </span>
            <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-4 shrink-0 fill-none stroke-stone-500 stroke-2 transition group-open:rotate-180">
              <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ul className="space-y-2.5 px-5 pt-1 pb-5">
            {note.items.map((item) => (
              <li key={item} className="flex gap-3 text-[0.95rem] leading-relaxed text-stone-800">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-lilac" />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      </div>
    </div>
  );
}
