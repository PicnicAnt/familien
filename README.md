# Familien

The family's calendar and lists. Next.js on Vercel, Postgres (Neon) with Drizzle, Google login via Auth.js.
UI text is Danish; code and URL paths are English. See [PLAN.md](PLAN.md) for the roadmap.

## Local development

No Docker needed: locally the database is PGlite, an embedded Postgres stored in `./.pglite`. It runs as its own small server (`npm run db:server`, port 5433) in a separate terminal, so restarting the app never interrupts it.

```powershell
npm install
copy .env.example .env.local   # then set AUTH_SECRET (npx auth secret) and SEED_ALLOWED_USERS
npm run db:server   # in its own terminal; leave it running, stop it with Ctrl+C
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000.

- Without a Google OAuth client yet, set `AUTH_DEV_LOGIN=true` in `.env.local` and log in with one of the emails in `SEED_ALLOWED_USERS`.
- `db:migrate`, `db:seed` and `db:studio` work while the app is running.
- Stop the database with Ctrl+C in its terminal (that closes it cleanly). Killing it mid-write can corrupt `.pglite`.

### Testing on a phone

The dev server listens on all network interfaces, and `next.config.ts` allows this PC's LAN addresses. On a phone on the same Wi-Fi, open `http://<pc-lan-ip>:3000` (the "Network" address `npm run dev` prints).

- Windows Firewall blocks this by default. Allow port 3000 on private networks once, from an administrator PowerShell:
  `New-NetFirewallRule -DisplayName "Familien dev server (port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private -RemoteAddress LocalSubnet`
- Use the developer login there. Google login can't work on a LAN IP: Google only accepts `localhost` or HTTPS addresses on a public domain as redirect URIs. Test Google login on the phone through the Vercel deployment.

## "Sortér efter butik"

Shopping lists have a button that orders open items by store section (produce, bakery, meat, dairy, pantry, snacks, drinks, frozen, household). Claude Haiku (`claude-haiku-5-5`) decides the section for item texts it hasn't seen before; answers are cached in the `grocery_categories` table, so known items sort instantly and cost nothing. Needs `ANTHROPIC_API_KEY` (locally in `.env.local`, on Vercel as an environment variable). To match your store's layout, reorder `GROCERY_SECTIONS` in `src/lib/grocery-sections.ts`. The same call picks an emoji per item (cached too), so items added later show their emoji at once.

## Autocomplete

Ticking an item off records it in `list_item_history` (per list, with a count). The add field suggests those items as you type, matching the start of any word, most used first, and leaves out items already on the list.

## Tilbud, madplan and preferences

- **Tilbud** (`/stores`): weekly offers from Rema 1000, Netto, 365discount and Meny, fetched from Tjek's unofficial API (the one behind eTilbudsavis), cached in `store_offers` and refreshed when older than 12 hours. The stores are listed in `src/lib/stores.ts`.
- **Shopping list**: open items get store/price tags. Claude Haiku matches item texts to offers; matches are cached in `offer_matches` until offers are fetched again.
- **Madplan** (`/meals`): dinner for the next 7 days, with cooking time and who's home per day. "Foreslå retter" asks Claude Opus 5.5 (`claude-opus-5-5`, with server-side refusal fallback) using everyone's preferences and this week's offers. Ingredients can be put on the first shopping list.
- **Familien** (`/family`): each person's food preferences in free text.

## If the local database won't start

Killing the database process in the middle of a write can corrupt `.pglite` ("PGlite failed to initialize properly"). Move the folder aside and rebuild it with `npm run db:migrate` and `npm run db:seed`, then log out and in again (the old session points at a user id that no longer exists).

## Database changes

1. Edit `src/lib/db/schema.ts`.
2. `npm run db:generate -- --name <what-changed>` creates a migration in `drizzle/`.
3. `npm run db:migrate` applies it locally. On Vercel, `vercel-build` applies migrations before building.

## Kalender

The overview and `/calendar` show events from the shared Google calendar "Familie", read-only, through a Google service account. Events are cached for 5 minutes. One-time setup:

1. In Google Cloud (the same project as the OAuth client), go to **APIs & Services → Library** and enable the **Google Calendar API**.
2. Go to **IAM & Admin → Service accounts → Create service account** (for example `familien-kalender`). It needs no roles. Open it, then **Keys → Add key → Create new key → JSON**, and download the file.
3. In Google Calendar (as Martin or Emilie), open the settings for **Familie**. Under **Share with specific people**, add the service account's email (`…@….iam.gserviceaccount.com`) with **See all event details**.
4. On the same settings page, under **Integrate calendar**, copy the **Calendar ID** (`…@group.calendar.google.com`).
5. Set three environment variables, in `.env.local` and in Vercel:
   - `GOOGLE_CALENDAR_ID`: the Calendar ID from step 4
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`: `client_email` from the JSON file
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: `private_key` from the JSON file, the whole `-----BEGIN PRIVATE KEY-----…` text. With the `\n` sequences as they are is fine. In `.env.local`, put it in double quotes.

Then delete the downloaded JSON file. If the page says the calendar isn't shared with the app, step 3 or 4 is wrong.

## Timer-beskeder

A timer in "Lav mad" also sends a push message to the phone when it ends, so it rings with the
screen off or the app closed. The page saves the timer (`cook_timers`); `/api/timers/due` sends
the ones that end within the next minute, each on its second.

1. Make VAPID keys (`node -e "console.log(require('web-push').generateVAPIDKeys())"`) and set
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and a long random `CRON_SECRET` in Vercel
   (Production), then redeploy: the public key is built into the page.
2. Vercel Hobby runs cron jobs at most once a day, so an outside scheduler calls the endpoint once
   a minute, e.g. a free job on cron-job.org: `GET https://<app>/api/timers/due` with the header
   `Authorization: Bearer <CRON_SECRET>`, every minute.
3. On the phone, start a timer once and allow notifications.

## Deploying to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. Add Neon from the Vercel Marketplace (Storage → Neon). It sets `DATABASE_URL`.
3. Set `AUTH_SECRET`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` in the project's environment variables.
4. Add `https://<your-domain>/api/auth/callback/google` to the OAuth client's redirect URIs in Google Cloud.
5. Deploy, then seed the allowlist once against Neon: put the Neon `DATABASE_URL` in `.env.local` temporarily and run `npm run db:seed`.

## Who can log in

Only active rows in the `allowed_users` table. Add someone with `npm run db:seed` (via `SEED_ALLOWED_USERS`) or with `npm run db:studio`.
