import Link from "next/link";
import { signOut } from "@/auth";
import { NavLinks } from "@/components/nav-links";
import { SkyBackground, SkyProvider } from "@/components/sky";
import { TIME_ZONE } from "@/lib/dates";
import { phaseForHour } from "@/lib/sky";
import { getMainShoppingListId } from "@/lib/lists";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";

async function logOut() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const shoppingListId = await getMainShoppingListId();
  const shoppingHref = shoppingListId ? `/lists/${shoppingListId}` : "/shopping";
  // The sky's time of day for the first paint; the browser keeps it up to date.
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }).format(new Date()));

  return (
    <SkyProvider initialPhase={phaseForHour(hour)}>
      <SkyBackground />
      <div className="flex min-h-screen flex-col">
        {/* Transparent over the sky; on iPhone it also clears the status bar. */}
        <header className="pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="font-display text-xl font-bold tracking-tight">
              {strings.appName}
            </Link>
            <NavLinks variant="top" shoppingHref={shoppingHref} />
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-stone-600 sm:inline">{user.name}</span>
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

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-28 sm:pb-10">{children}</main>

        <NavLinks variant="bottom" shoppingHref={shoppingHref} />
      </div>
    </SkyProvider>
  );
}
