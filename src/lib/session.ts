import "server-only";
import { cacheLife } from "next/cache";
import { redirect } from "next/navigation";
import { auth, findAllowedUser } from "@/auth";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  /** Can give and take access (Indstillinger → Adgang). */
  isAdmin: boolean;
};

/**
 * Returns the logged-in user, or null. Use in route handlers that answer 401 themselves.
 *
 * The user is looked up by email on every request (once per request), not taken from the
 * login cookie: the cookie's id goes stale if the database is rebuilt, and a user removed
 * from the allowlist (or made inactive) loses access at once instead of when the cookie expires.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Private to this login (it reads the cookie): kept only in this browser, never on the
  // server, and calls within one request share the result. That lets the menu links prefetch
  // a page's content for this user, so a page change shows it at once.
  "use cache: private";
  cacheLife("default");
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  const allowed = await findAllowedUser(email);
  if (!allowed) return null;
  return { id: allowed.id, name: allowed.displayName, email: allowed.email, isAdmin: allowed.isAdmin };
}

/**
 * Returns the logged-in user, or redirects to /login.
 * Call this in every page and server action that needs a user; do not rely on the proxy alone.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

/**
 * Returns the logged-in user if they are an admin; others go to the front page. Indstillinger
 * (Adgang, Forbrug, release notes, Dokumentation) is for admins only.
 */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/");
  return user;
}
