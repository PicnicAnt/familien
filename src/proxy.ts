// Redirects unauthenticated requests to /login (see the `authorized` callback in src/auth.ts).
// Pages and server actions still check the session themselves via requireUser().
export { auth as proxy } from "@/auth";

export const config = {
  matcher: [
    // Everything except Auth.js routes, Next.js internals and the static files in public.
    // Only those: "/lists/x.png" is a page (its id is "x.png") and needs a login.
    "/((?!api/auth|api/timers|sw\\.js|_next/static|_next/image|favicon.ico|(?:stores/)?[^/]+\\.(?:png|svg|jpg|jpeg|webp|ico|webmanifest)$).*)",
  ],
};
