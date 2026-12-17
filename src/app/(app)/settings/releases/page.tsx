import { RELEASE_NOTES } from "@/lib/release-notes";
import { strings } from "@/lib/strings";
import { SubpageHeader } from "../subpage-header";

const dateLabel = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Release notes: what is new, newest first. */
export default function ReleasesPage() {
  return (
    <div className="space-y-4">
      <SubpageHeader title={strings.settings.releasesTitle} intro={strings.settings.releasesIntro} />
      {RELEASE_NOTES.map((note) => (
        <section key={note.date} aria-labelledby={`release-${note.date}`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 id={`release-${note.date}`} className="text-sm font-medium text-stone-600 first-letter:uppercase">
            <time dateTime={note.date}>{dateLabel.format(new Date(`${note.date}T00:00:00Z`))}</time>
          </h2>
          <ul className="mt-3 space-y-2.5">
            {note.items.map((item) => (
              <li key={item} className="flex gap-3 text-[0.95rem] leading-relaxed text-stone-800">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-lilac" />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
