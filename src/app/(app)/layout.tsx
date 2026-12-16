import Link from "next/link";
import { cacheLife } from "next/cache";
import { Suspense } from "react";
import { signOut } from "@/auth";
import { NavFrame, NavLinks } from "@/components/nav-links";
import { Family, Grass } from "@/components/meadow";
import { SkyBackground, SkyProvider } from "@/components/sky";
import { isActivityId } from "@/lib/activities";
import { TIME_ZONE } from "@/lib/dates";
import { getFamilyMembers } from "@/lib/family";
import { isLookId } from "@/lib/looks";
import { phaseForHour } from "@/lib/sky";
import { getListLinks } from "@/lib/lists";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";

async function logOut() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

/**
 * The sky's time of day for the first paint, shared by everyone and redone every few
 * minutes; the browser keeps it up to date after that.
 */
async function skyPhase() {
  "use cache";
  cacheLife("minutes");
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }).format(new Date()),
  );
  return phaseForHour(hour);
}

/**
 * The frame of every page. It is prerendered and shown at once: the parts that need the
 * login (the user's name, the lists in the menu) stream in after it.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SkyProvider initialPhase={await skyPhase()}>
      <SkyBackground />
      <Grass />
      <Suspense>
        <Meadow />
      </Suspense>
      <div className="flex min-h-screen flex-col">
        {/* Transparent over the sky; on iPhone it also clears the status bar. */}
        <header className="pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="font-display text-xl font-bold tracking-tight">
              {strings.appName}
            </Link>
            <Suspense fallback={<NavFrame variant="top" />}>
              <Menu variant="top" />
            </Suspense>
            <div className="flex items-center gap-3 text-sm">
              <Suspense>
                <UserName />
              </Suspense>
              <Link
                href="/usage"
                aria-label={strings.usage.title}
                title={strings.usage.title}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[rgba(255,255,255,0.16)] bg-night/40 text-stone-700 hover:bg-night/70"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
                </svg>
              </Link>
              <form action={logOut}>
                <button
                  type="submit"
                  className="min-h-11 rounded-xl border border-[rgba(255,255,255,0.16)] bg-night/40 px-3.5 font-medium text-stone-700 hover:bg-night/70"
                >
                  {strings.auth.logout}
                </button>
              </form>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4">{children}</main>
        {/* Free room under every page: scrolled to the bottom, the family on the grass shows. */}
        <div aria-hidden className="h-[calc(190px+max(env(safe-area-inset-bottom),0.5rem))] shrink-0 sm:h-40" />

        <Suspense fallback={<NavFrame variant="bottom" />}>
          <Menu variant="bottom" />
        </Suspense>
      </div>
    </SkyProvider>
  );
}

async function Menu({ variant }: { variant: "top" | "bottom" }) {
  await requireUser();
  const lists = (await getListLinks()).filter((list) => list.showInMenu);
  return (
    <NavLinks
      variant={variant}
      lists={lists.map((list) => ({ id: list.id, name: list.name, icon: list.icon }))}
    />
  );
}

async function Meadow() {
  await requireUser();
  const members = await getFamilyMembers();
  return (
    <Family
      members={members.map((member) => ({
        id: member.id,
        name: member.name,
        color: member.color,
        role: member.role,
        activities: member.activities.filter(isActivityId),
        looks: member.looks.filter(isLookId),
      }))}
    />
  );
}

async function UserName() {
  const user = await requireUser();
  return <span className="hidden text-stone-600 sm:inline">{user.name}</span>;
}
