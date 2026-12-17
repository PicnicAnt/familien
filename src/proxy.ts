// Redirects unauthenticated requests to /login (see the `authorized` callback in src/auth.ts).
// Pages and server actions still check the session themselves via requireUser().
export { auth as proxy } from "@/auth";

export const config = {
  matcher: [
    // Everything except Auth.js routes, Next.js internals and static files.
    "/((?!api/auth|api/timers|sw\\.js|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|jpeg|webp|ico|webmanifest)$).*)",
  ],
};
