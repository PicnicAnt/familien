import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth, findAllowedUser } from "@/auth";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
};

/**
 * Returns the logged-in user, or null. Use in route handlers that answer 401 themselves.
 *
 * The user is looked up by email on every request (once per request), not taken from the
 * login cookie: the cookie's id goes stale if the database is rebuilt, and a user removed
 * from the allowlist (or made inactive) loses access at once instead of when the cookie expires.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Belongs to this request: Auth.js reads the clock before the cookie, which Cache
  // Components would otherwise take for part of the prerendered page.
  await connection();
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  const allowed = await findAllowedUser(email);
  if (!allowed) return null;
  return { id: allowed.id, name: allowed.displayName, email: allowed.email };
});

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
