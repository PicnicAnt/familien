import Link from "next/link";
import { signOut } from "@/auth";
import { NavLinks } from "@/components/nav-links";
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

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            {strings.appName}
          </Link>
          <NavLinks variant="top" shoppingHref={shoppingHref} />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-stone-600 sm:inline">{user.name}</span>
            <form action={logOut}>
              <button
                type="submit"
                className="rounded-lg px-3 py-2 font-medium text-stone-600 hover:bg-stone-100"
              >
                {strings.auth.logout}
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-24 sm:pb-10">{children}</main>

      <NavLinks variant="bottom" shoppingHref={shoppingHref} />
    </div>
  );
}
