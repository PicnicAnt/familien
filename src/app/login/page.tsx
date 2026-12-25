import { AuthError } from "next-auth";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth, findAllowedUser, isDevLoginEnabled, signIn } from "@/auth";
import { strings } from "@/lib/strings";

async function signInWithGoogle() {
  "use server";
  await signIn("google", { redirectTo: "/" });
}

async function signInWithDevLogin(formData: FormData) {
  "use server";
  try {
    await signIn("dev-login", { email: formData.get("email"), redirectTo: "/" });
  } catch (error) {
    // signIn throws a redirect on success; only handle real auth failures here.
    if (error instanceof AuthError) {
      redirect(`/login?error=${error.type}`);
    }
    throw error;
  }
}

/** The page is prerendered; only the login check and an error from the address wait. */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-sm ring-1 ring-stone-200">
        <h1 className="text-3xl font-semibold tracking-tight">{strings.appName}</h1>
        <p className="mt-2 text-stone-600">{strings.auth.intro}</p>

        <Suspense>
          <LoginState searchParams={searchParams} />
        </Suspense>

        <form action={signInWithGoogle} className="mt-8">
          <button
            type="submit"
            className="w-full rounded-xl bg-stone-900 px-4 py-3 font-medium text-white transition hover:bg-stone-700"
          >
            {strings.auth.googleButton}
          </button>
        </form>

        {isDevLoginEnabled && (
          <form
            action={signInWithDevLogin}
            className="mt-8 border-t border-dashed border-stone-300 pt-6"
          >
            <h2 className="text-sm font-semibold text-stone-700">{strings.auth.devLoginTitle}</h2>
            <p className="mt-1 text-xs text-stone-500">{strings.auth.devLoginHint}</p>
            <label className="mt-3 block text-sm text-stone-700" htmlFor="email">
              {strings.auth.emailLabel}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2"
            />
            <button
              type="submit"
              className="mt-3 w-full rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-50"
            >
              {strings.auth.devLoginButton}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

/**
 * Sends someone already logged in on to the app, and shows a login error from the address.
 * Someone whose access was taken away still has the login cookie: they stay here and are told,
 * since the app would only send them back.
 */
async function LoginState({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  // The login is read at request time, never prerendered.
  await io();
  const email = (await auth())?.user?.email;
  if (await findAllowedUser(email)) redirect("/");
  const errorCode = typeof error === "string" ? error : email ? "AccessDenied" : undefined;
  if (!errorCode) return null;
  return (
    <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
      {strings.auth.errors[errorCode] ?? strings.auth.errors.default}
    </p>
  );
}
