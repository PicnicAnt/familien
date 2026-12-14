# Familien – Plan

A family app for Martin, Emilie, Birka, Ronja and Erik. Code is in English; the UI is in Danish. URL paths are in English.

Version 1 covers: Google login (allowlisted), reading the family Google Calendar, and shopping/todo lists. Aula integration is deferred.

## Stack

| Part | Choice |
|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind, hosted on Vercel Hobby (free, personal use) |
| Login | Auth.js (NextAuth v5) with the Google provider. The `signIn` callback rejects any email not in `allowed_users` |
| Database | Neon Postgres (free tier), connected via the Vercel Marketplace |
| ORM | Drizzle ORM + drizzle-kit migrations |
| Calendar | Google Calendar API through a service account that the family calendar is shared with (read-only). Key stored as a Vercel env var. Results cached ~5 min |
| Lists | Server actions writing to Postgres; optimistic UI; refresh on focus plus light polling |

## Architecture

```
Browser (Danish UI, installable PWA)
        │
        ▼
Next.js on Vercel
  ├─ Auth.js: Google login → check allowed_users
  ├─ Route protection: unauthenticated → /login
  ├─ /calendar → Google Calendar API (service account, cached)
  ├─ /lists + server actions → Drizzle → Neon Postgres
  └─ (later) Aula → aula-mcp on a Raspberry Pi, via a tunnel
```

### Tables

- `allowed_users`: email, display name, active
- `family_members`: name, role (adult/child), colour. Seeded with Martin, Emilie, Birka, Ronja, Erik
- `todo_lists`: name, type (shopping/todo), sort order
- `todo_items`: list, text, done, created by, created at, completed at, sort order

### Routes

- `/` – dashboard (upcoming events + shopping list)
- `/calendar` – calendar
- `/lists` – all lists
- `/lists/[id]` – one list
- `/login` – login

## Notes

- Vercel runs in UTC: all dates are converted to `Europe/Copenhagen` and formatted with `da-DK`.
- Google OAuth needs exact redirect URIs, so only production and `localhost` can log in (not preview deployments).
- Vercel Hobby cron jobs run at most once a day (matters for Aula polling later).
- Moving to a Raspberry Pi later: build with `output: "standalone"` into a Docker image, run Postgres in a container, and swap the Neon driver for the standard Postgres driver (one file).

## Phases

**Phase 0 – Accounts (Martin)**
- Google Cloud project with:
  - an OAuth client (done for localhost, 2026-12-13; Google login works locally). Still to add: `https://<vercel-domain>/api/auth/callback/google` once deployed. Turn off `AUTH_DEV_LOGIN` then.
  - a service account with a JSON key
  - the Google Calendar API enabled
- Share the family calendar with the service account's email ("See all event details").
- Vercel and GitHub accounts; add Neon from the Vercel Marketplace.

**Phase 1 – Skeleton** (done, except connecting Vercel)
- Next.js, Tailwind, Drizzle with migrations, seed data (allowed emails, family members)
- Auth.js with the allowlist and route protection
- Danish layout and navigation
- Connect the GitHub repository to Vercel

**Phase 2 – Calendar** (built 2026-12-14; needs the service account and the "Familie" calendar shared with it, see README → "Kalender")
- "Kommende begivenheder" view, grouped by day: `/calendar` shows 30 days, the overview the next few days

**Phase 3 – Lists** (done)
- Shopping and todo lists: add, tick off, edit, delete, drag to reorder, clear completed
- Create, rename and delete lists
- Adding an item that was ticked off puts it back; duplicates are skipped; pasting several lines adds one item per line
- Changes from the other phone appear within 5 seconds (polling while the page is visible)
- Phone-first quick add

**Phase 4 – Polish**
- PWA (installable on phones)
- Empty and error states, "Log ud" button

**Later**
- Add events to the calendar
- Live list updates
- Admin screen for allowed users
- Aula (on a Raspberry Pi, using the community aula-mcp server)
