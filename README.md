# Follower City

A shared 3D city where every follower gets a house. The house is generated from the handle, so the same name always looks the same. Lots are first come, first served: join order spirals out from downtown center, through midtown, then the suburbs. The grid keeps growing as more people join.

Joining requires Sign in with X. The handle comes from the signed-in account, not from a text box. Until `X_CLIENT_ID` and `X_CLIENT_SECRET` are set, the city stays open as a map and the Join button reads "Sign in with X opens soon". An optional follower sync can still pre-grant lots when you add a bearer token.

## Launch checklist

Do these in order the night you go live.

1. Create a Postgres database. [Neon](https://neon.tech) is the easiest host for Vercel. Create a project, then copy the **pooled** connection string (the host contains `-pooler`).
2. If the string includes `channel_binding=require` and the app cannot connect, delete that parameter.
3. Deploy this project to Vercel (commands below).
4. Set the environment variables in Vercel → Project → Settings → Environment Variables. Required and recommended ones are in the table. Use `.env.example` as the list.
5. Set `OWNER_HANDLE` to your X handle **before** the first visit, if you want the center lot.
6. Open the production URL once. The app creates the tables if you have not migrated, and places the owner at lot 0 when that lot is free.
7. Sign in with X in a private window and confirm the new house is visible. Open `/@thatHandle` and confirm the camera flies there.
8. Optional, before you announce: turn on X sync (below) so followers get lots. A follower who later signs in keeps that lot.
9. Set `NEXT_PUBLIC_SITE_URL` to the real `https://` domain and redeploy so share links and link previews use it.
10. Post your house: `/@yourhandle`.

You can also create the tables yourself before the first visit:

```bash
DATABASE_URL="postgres://..." npm run db:migrate
```

### Deploy on Vercel

Production is live at [https://follower-city-beta.vercel.app](https://follower-city-beta.vercel.app) on the Vercel project `follower-city` (team `1veso-team`, Hobby). The database is Neon in Frankfurt (`eu-central-1`), branch `production`. Migrations are applied, and `@AeternitasNex` is on lot 0. Do not run `SEED_DEMO_RESIDENTS` or `SEED_DEMO_CAMPAIGN` against it.

The framework preset must stay **Next.js**. A preset of Other serves the `public/` folder and every route 404s. Vercel Authentication was turned off so the `*.vercel.app` URL is public. The commands below are for a later redeploy. Vercel's Git screen does not list Origin, so use the CLI.

```bash
npm install
npx vercel login
npx vercel link

# Secrets. Paste the real values when the CLI prompts. Do not put them in the repo.
printf '%s' '<POOLED_NEON_DATABASE_URL>' | npx vercel env add DATABASE_URL production
printf '%s' '<X_BEARER_TOKEN>' | npx vercel env add X_BEARER_TOKEN production
printf '%s' '<CRON_SECRET>' | npx vercel env add CRON_SECRET production
printf '%s' '<ADMIN_PASSWORD>' | npx vercel env add ADMIN_PASSWORD production
printf '%s' '<SESSION_SECRET>' | npx vercel env add SESSION_SECRET production
printf '%s' '<X_CLIENT_ID>' | npx vercel env add X_CLIENT_ID production
printf '%s' '<X_CLIENT_SECRET>' | npx vercel env add X_CLIENT_SECRET production
printf '%s' '<STRIPE_SECRET_KEY>' | npx vercel env add STRIPE_SECRET_KEY production
printf '%s' '<STRIPE_WEBHOOK_SECRET>' | npx vercel env add STRIPE_WEBHOOK_SECRET production
printf '%s' '<RESEND_API_KEY>' | npx vercel env add RESEND_API_KEY production

# Everything else. Safe to paste as written.
printf '%s' 'AeternitasNex' | npx vercel env add OWNER_HANDLE production
printf '%s' 'https://YOUR_DOMAIN' | npx vercel env add NEXT_PUBLIC_SITE_URL production
printf '%s' '24' | npx vercel env add DOWNTOWN_MAX_INDEX production
printf '%s' '120' | npx vercel env add MIDTOWN_MAX_INDEX production
printf '%s' '8' | npx vercel env add JOIN_RATE_LIMIT production
printf '%s' '600' | npx vercel env add JOIN_RATE_WINDOW_SEC production
printf '%s' 'false' | npx vercel env add SEED_DEMO_RESIDENTS production
printf '%s' 'false' | npx vercel env add SEED_DEMO_CAMPAIGN production
printf '%s' 'false' | npx vercel env add X_SYNC_ENABLED production
printf '%s' '<X_OWNER_USER_ID>' | npx vercel env add X_OWNER_USER_ID production
printf '%s' '10' | npx vercel env add X_SYNC_MAX_PAGES production
printf '%s' '3' | npx vercel env add PG_POOL_MAX production
printf '%s' '<ADVERTISE_EMAIL>' | npx vercel env add ADVERTISE_EMAIL production
printf '%s' 'false' | npx vercel env add STRIPE_MOCK production
printf '%s' '<RESEND_FROM>' | npx vercel env add RESEND_FROM production

npx vercel --prod
```

Leave the Stripe, Resend, X client, cron, and admin values unset until you are ready to sell, sign in, or sync. `STRIPE_MOCK` must stay `false` on Vercel. `ALLOW_UNVERIFIED_JOIN` must stay unset in production. Skip any `env add` whose placeholder you are not filling in yet. `OWNER_HANDLE` must be set before the first production request if lot 0 is not already taken. It is already taken by `@AeternitasNex`. `SESSION_SECRET` should be set before sign-in is turned on. Without the X client keys the site stays read-only.

After the first deploy, replace `https://YOUR_DOMAIN` with the printed URL and run `npx vercel --prod` again. Pull the vars locally with `npx vercel env pull .env.local` if you want this machine to match production. `.env.local` is gitignored.

If you later mirror the repo to GitHub, GitLab, or Bitbucket, import that mirror in Vercel for automatic deploys. Set the same env vars on the new project.

### Sign in with X

The city is readable with nobody setting these. Sign-in turns on only when `X_CLIENT_ID`, `X_CLIENT_SECRET`, and `SESSION_SECRET` are all set.

In the [X developer portal](https://developer.x.com), open the app and set User authentication settings:

- App permissions: **Read**
- Type of App: **Web App** (confidential client). Native app is the public-client type and is the wrong one here.
- OAuth 2.0. The site uses Authorization Code with PKCE. Do not request the `offline.access` scope. The access token is used once, for `GET /2/users/me`.
- Callback URI / Redirect URL, exactly:
  - `https://follower-city-beta.vercel.app/api/auth/x/callback`
  - `http://127.0.0.1:3847/api/auth/x/callback` if you also sign in against a local server
- Website URL: `https://follower-city-beta.vercel.app`
- If the form asks for a privacy policy URL: `https://follower-city-beta.vercel.app/privacy`
- Then put the client id and client secret in `X_CLIENT_ID` and `X_CLIENT_SECRET`, and a long random `SESSION_SECRET`. Redeploy.

The redirect URI the server sends is `NEXT_PUBLIC_SITE_URL` plus `/api/auth/x/callback`. If that site URL changes, register the new callback before signing in.

The session is an httpOnly cookie (`fc_session`) signed with `SESSION_SECRET`, about 14 days, `SameSite=Lax`, and `Secure` in production. The OAuth `state` and PKCE verifier live in a second httpOnly cookie for 10 minutes. Sign out clears the session.

The stable identity is the numeric X user id (`x_user_id`, unique). Username, display name, and profile image are stored beside it and updated on the next sign-in. The lot (`join_index`) does not change. Sign-in links an existing unlinked row when the normalized username matches, including the founder row, before it creates a house. `X_OWNER_USER_ID` pins that user id to the founder house. The live username is `@AeternitasNex`. Lot 0 keeps seed `aeternitaxnex`, so the tower does not change, and `/@AeternitaxNex` redirects there. The old spelling is reserved and cannot be claimed.

The building hash uses a `seed` column, not the live username:

- Rows that already existed keep `seed` equal to the handle they were created with. Lot 0 keeps seed `aeternitaxnex`, so the house looks the same as it did before the public name became `@AeternitasNex`.
- A new sign-in, and a follower created by sync with an id, uses `seed = x:<user id>`. A later username change updates `handle` and the `/@handle` link, and leaves `seed` and the lot alone, so the building does not change shape.
- If the new username is already another house, the rename is refused and the old handle stays. A row with no X id yet is not merged into a different account either. Signing in as that username links the id onto the existing row and keeps its seed. That is how the founder on lot 0, and any follower reserved before they sign in, attach.

`@AeternitasNex` stays on lot 0. When that account signs in, the X user id stays on the existing founder row. A session whose house has source `owner` can open `/admin`, in addition to `ADMIN_PASSWORD`.

`ALLOW_UNVERIFIED_JOIN=true` restores the old typed-handle form for local testing. It does nothing when `NODE_ENV=production`, and it does nothing once the X keys are set.

### X follower sync (optional)

The city is fully usable with nobody setting these. Sync is a no-op unless `X_SYNC_ENABLED=true` and `X_BEARER_TOKEN` are both set. Sign-in and browsing never call the follower API. Claiming a house uses the OAuth user id already returned at sign-in, so it does not spend extra X credits.

1. In the [X developer portal](https://developer.x.com), create an app and copy the bearer token into `X_BEARER_TOKEN`.
2. Put your numeric user id (not the @handle) in `X_OWNER_USER_ID`. Look it up with `GET https://api.x.com/2/users/by/username/yourhandle` using the bearer token.
3. Set `CRON_SECRET` to a long random string. The sync route rejects calls without `Authorization: Bearer <CRON_SECRET>`.
4. Leave the caps at their defaults unless you want a smaller bill. `X_SYNC_MAX_USERS_PER_RUN` (500) is the most users one run will read. `X_SYNC_DAILY_USER_CAP` (1000) is the most users read in a UTC day. `X_SYNC_MAX_PAGES` (10) is only a safety stop on how many pages one run will walk.
5. Trigger it once:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR_DOMAIN/api/cron/sync-followers
```

`vercel.json` schedules that route once a day at 05:00 UTC. The Hobby plan rejects a 15-minute cron, so the committed schedule stays daily. A Pro plan, or any external scheduler hitting the same URL, can run it more often.

Each X user id is stored with the time it was last read. A run keeps the pagination token when it stops early, so the next run continues instead of paying for those pages again. It stops walking as soon as a page contains a follower it has already stored. `/admin` shows whether sync is on, the last run, and how many users were read today and this month.

Turn sync on **before** you post the city if you care about real followers getting downtown. When that person later signs in, they get the lot already reserved for them. Sign-in, not the typed form, is what proves the account.

## Environment variables

| Variable | Required | Default | What it does |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | | Postgres connection string. On Neon, use the pooled URL. |
| `OWNER_HANDLE` | no | empty | Founder handle. Gets lot 0 when that lot is still free. |
| `NEXT_PUBLIC_SITE_URL` | recommended | `https://$VERCEL_URL` or localhost | Absolute URL for share links and previews. No trailing slash. |
| `DOWNTOWN_MAX_INDEX` | no | `24` | Last downtown join index. 24 is a full 5×5 core (ring 2). |
| `MIDTOWN_MAX_INDEX` | no | `120` | Last midtown join index. 120 fills the 11×11 city (ring 5). Everyone after that is suburbs. |
| `JOIN_RATE_LIMIT` | no | `8` | Older name for the claim IP cap. Used when `RATE_CLAIM_IP` is unset. |
| `JOIN_RATE_WINDOW_SEC` | no | `600` | Older name for the shared window. Used when `RATE_WINDOW_SEC` is unset. |
| `RATE_WINDOW_SEC` | no | `600` | Shared window for auth, claim, analytics, and checkout limits. |
| `RATE_AUTH_IP` | no | `30` | Sign-in starts and callbacks per IP per window. |
| `RATE_AUTH_SESSION` | no | `12` | Same, per signed-in session when one exists. |
| `RATE_CLAIM_IP` | no | `8` | Claim and public-form posts per IP per window. |
| `RATE_CLAIM_SESSION` | no | `6` | Same, per session. |
| `RATE_ANALYTICS_IP` | no | `240` | Analytics and ad events per IP per window. |
| `RATE_ANALYTICS_SESSION` | no | `120` | Same, per visitor id or session. |
| `RATE_CHECKOUT_IP` | no | `10` | Stripe checkout creates per IP per window. |
| `RATE_CHECKOUT_SESSION` | no | `6` | Same, per signed-in session. |
| `RATE_ADMIN_IP` | no | `5` | Admin password attempts per IP, then a lockout. |
| `RATE_ADMIN_WINDOW_SEC` | no | `900` | Window for the admin attempt counter. |
| `RATE_ADMIN_LOCK_SEC` | no | `1800` | How long the desk stays locked after too many failures. |
| `SEED_DEMO_RESIDENTS` | no | `false` | Dev only. Inserts sample houses when the city has no real residents. Leave false in production. |
| `X_CLIENT_ID` | for sign-in | empty | OAuth 2.0 client id from the X developer portal. |
| `X_CLIENT_SECRET` | for sign-in | empty | OAuth 2.0 client secret. |
| `SESSION_SECRET` | for sign-in | empty | HMAC secret for the session and OAuth state cookies. |
| `ALLOW_UNVERIFIED_JOIN` | no | `false` | Dev only. Typed handles on `/api/join`. Ignored in production. |
| `X_SYNC_ENABLED` | no | `false` | Turn on follower sync. Still does nothing without `X_BEARER_TOKEN`. |
| `X_BEARER_TOKEN` | for sync | | X API bearer token. |
| `X_OWNER_USER_ID` | for sync | | Numeric X user id of the account whose followers join. Also pins that id to the founder house. |
| `X_SYNC_MAX_USERS_PER_RUN` | no | `500` | Hard cap on follower records read from X in one run. |
| `X_SYNC_DAILY_USER_CAP` | no | `1000` | Hard cap on follower records read from X per UTC day. |
| `X_SYNC_MAX_PAGES` | no | `10` | Safety cap on pages walked in one run. |
| `CRON_SECRET` | for sync | | Bearer secret for `/api/cron/sync-followers`. |
| `PG_POOL_MAX` | no | `3` | Connections per server process. Keep low on Vercel. |
| `ADMIN_PASSWORD` | to sell | empty | Unlocks `/admin`. Unset means the desk 404s. |
| `ADVERTISE_EMAIL` | no | empty | Contact address on `/advertise`. |
| `STRIPE_SECRET_KEY` | for upgrades | empty | Stripe secret. Test keys (`sk_test_`) keep Checkout in test mode. Unset hides upgrades. |
| `STRIPE_WEBHOOK_SECRET` | for upgrades | empty | Signing secret for `/api/stripe/webhook`. |
| `STRIPE_MOCK` | local only | `false` | Fake checkout. Ignored in production. |
| `RESEND_API_KEY` | for upgrades | empty | Sends the confirmation link. |
| `RESEND_FROM` | for upgrades | empty | From address Resend is allowed to use. |
| `SEED_DEMO_CAMPAIGN` | no | `false` | Dev only. Inserts a sample Northline campaign. |

Square-aligned thresholds look best because each ring of the spiral fills a square: `0, 8, 24, 48, 80, 120, 168, 224, 288, 360, 440`. With the defaults, the first 25 people are downtown towers, the next are midtown blocks, and later houses are suburban villas. The same seed always rebuilds the same colors, height, and props. For houses created before X sign-in, that seed is the handle. For houses created from an X account, it is `x:` plus the user id.

## How to sell the first sponsorship

The city looks the same until a campaign is active. Slots are a price list in the database. They do not draw anything by themselves.

1. Set `ADMIN_PASSWORD` and open `/admin`.
2. Pick a slot (downtown rooftop, a facade, District Zero, a district name, or the corner card).
3. Create a campaign: advertiser, one-line headline, an `https` image or a PNG/JPEG/WebP upload, the click-through URL, optional discount code, dates, and the amount you booked.
4. Mark it active. Within a few seconds the placement appears for everyone. If the image is blocked by CORS, the board falls back to a "Your brand here" card that links to `/advertise`.
5. Send agencies to `/advertise`. It shows live resident and session numbers, the rate card, and a brief form.
6. Download the CSV from the desk for impressions, CTR, dwell, upgrade sales, and booked amounts.

Two campaigns on one slot rotate every 20 seconds, in the same order for every visitor.

House upgrades stay hidden until `STRIPE_SECRET_KEY` is set. Checkout is Stripe test mode when the key is `sk_test_...`. Only the signed-in X account can buy an upgrade for their own house. The webhook marks the receipt paid and puts the cosmetic on that house. An email is optional: if the buyer typed one, and `RESEND_API_KEY` and `RESEND_FROM` are set, they get a receipt. Older receipts that were paid but not applied can still be finished at `/upgrade/claim/[token]`.

`STRIPE_MOCK=true` is a local checkout stand-in for development only. It does nothing when `NODE_ENV=production`.

Vercel Cron is unrelated to ads. Point Stripe's webhook at `https://YOUR_DOMAIN/api/stripe/webhook` and put the signing secret in `STRIPE_WEBHOOK_SECRET`.

## Local development

Requires Node 20+ and Postgres.

```bash
# example local database
createuser follower --pwprompt   # password: follower
createdb -O follower follower_city
createdb -O follower follower_city_test
cp .env.example .env
# edit DATABASE_URL if your local user is different
npm install
npm run db:migrate
npm test
npm run dev
```

Open http://127.0.0.1:3847. `npm test` runs the lot, tier, and handle tests, plus join tests against `DATABASE_URL_TEST` or `postgres://follower:follower@127.0.0.1:5432/follower_city_test`. It refuses to run those deletes against a database whose name does not include `test`.

## What visitors can do

- Sign in with X. The house uses the account X returns. A repeat sign-in returns the same lot, even if the username changed.
- Search, filter Downtown / Midtown / Suburbs, and click a house. Your own house is marked You and has Share my house.
- Share `/@handle`. The camera flies to that house. `/@handle` has an Open Graph preview.
- Until X sign-in is configured, the map is read-only and Join says "Sign in with X opens soon".

New residents show up for everyone else within a few seconds. No refresh.

## Stack

Next.js (App Router), React, Three.js, Tailwind, Postgres (`postgres` driver, works with Neon or any Postgres). Schema lives in `db/migrations/` and is applied by `npm run db:migrate` or automatically on the first request.
