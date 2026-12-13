import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
};

/**
 * Returns the logged-in user, or redirects to /login.
 * Call this in every page and server action that needs a user; do not rely on the proxy alone.
 */
export async function requireUser(): Promise<CurrentUser> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) {
    redirect("/login");
  }
  return { id: user.id, name: user.name ?? user.email, email: user.email };
}
