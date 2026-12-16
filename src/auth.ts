import { and, eq } from "drizzle-orm";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { db, schema } from "@/lib/db";

/**
 * Looks up an active allowlisted user by email (case-insensitive).
 */
/** The active allowlist entry for an email, or null. */
export async function findAllowedUser(email: string | null | undefined) {
  if (!email) return null;
  const [user] = await db
    .select()
    .from(schema.allowedUsers)
    .where(
      and(
        eq(schema.allowedUsers.email, email.toLowerCase()),
        eq(schema.allowedUsers.isActive, true),
      ),
    )
    .limit(1);
  return user ?? null;
}

/**
 * Development-only login that skips Google, so the app can be tried locally
 * before the Google OAuth client exists. It still requires an allowlisted email.
 * Enabled only when NODE_ENV is "development" AND AUTH_DEV_LOGIN is "true".
 */
export const isDevLoginEnabled =
  process.env.NODE_ENV === "development" && process.env.AUTH_DEV_LOGIN === "true";

const providers: NextAuthConfig["providers"] = [Google];

if (isDevLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev-login",
      name: "Udviklerlogin",
      credentials: { email: { label: "E-mail", type: "email" } },
      async authorize(credentials) {
        const user = await findAllowedUser(String(credentials?.email ?? ""));
        return user ? { id: user.id, email: user.email, name: user.displayName } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider === "google") {
        // Only accept Google accounts whose email Google has verified.
        if (!profile?.email_verified) return false;
        return (await findAllowedUser(profile.email)) !== null;
      }
      if (account?.provider === "dev-login") {
        return isDevLoginEnabled && (await findAllowedUser(user.email)) !== null;
      }
      return false;
    },
    async jwt({ token, trigger }) {
      // On sign-in, swap the provider's id/name for our own allowlist record.
      if (trigger === "signIn") {
        const allowed = await findAllowedUser(token.email);
        if (allowed) {
          token.sub = allowed.id;
          token.name = allowed.displayName;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
    // Used by src/proxy.ts to decide whether a request may continue.
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (pathname.startsWith("/login")) return true;
      // Lists shared with a link: public, read-only (src/app/del/[token]).
      if (pathname.startsWith("/del/")) return true;
      return !!auth?.user;
    },
  },
});
