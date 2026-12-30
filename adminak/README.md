# Adminak

**Your self-hosted personal intelligence console.** Adminak connects to your mailboxes and scans them continuously. It turns the mail into structured information: subscriptions, bills, money, career, travel, orders, security and the people writing to you. It raises alerts when something needs you, and keeps you posted by email, push, Slack, Telegram and more.

Adminak runs on your own server. Your mail is read only, analysed locally by a built-in engine (no AI required), and stored in a single SQLite file you control.

---

## What it does

| Area | What Adminak tracks |
| --- | --- |
| **Subscriptions** | Every recurring charge rebuilt from receipts and renewal notices: price, cycle, next renewal, payment method, total spent and price history. It flags price increases, trials about to convert, failed payments, overlapping services ("2 video streaming subscriptions") and annual-plan savings. |
| **Bills** | Card statements, utilities, phone, internet and insurance, with the amount due, minimum due, due date and autopay status. Payment confirmations mark bills paid. Overdue bills escalate. |
| **Money** | Transactions from receipts, bank alerts **and your bank feeds** (Capital One and other banks via Teller or SimpleFIN, or CSV/OFX statements). Balances, net worth over time, spending by month and category, top merchants, income, fraud and low-balance alerts, refunds, tax documents and statements. |
| **Banks & cards** | Checking, savings and card balances, card utilization, and every transaction, matched to the receipts in your mail so a purchase is counted once. Card payments and transfers between your own accounts are never counted as spending. Subscriptions that never email a receipt are found from the bank feed. Bank fees and likely double charges raise alerts. |
| **Career** | A pipeline by company: applied → in review → assessment → interviewing → offer or closed. Recruiter outreach and interview times are included. |
| **Travel** | Flights, stays, rentals and rides, with confirmation numbers, check-in reminders and itinerary changes. |
| **Orders** | Shipments, deliveries, delays and returns, with tracking links. |
| **Security** | New sign-ins, password and 2FA changes, breach notices and suspicious activity. Verification codes are redacted before storage. |
| **People & events** | Invitations, tickets, reservations, appointments and real humans who wrote to you. |

You also get:

- **Alerts:** about 45 alert types with severities, snooze, bulk actions and reminders ahead of renewals, trials, bills, trips and interviews.
- **Your personal email, kept up to date:**
  - Instant alerts, with quiet hours.
  - A daily brief, plus weekly and monthly reports.
  - Mobile-first HTML email templates that work in dark mode. Every template also has a plain-text version.
- **A mobile-first dashboard that behaves like a native app:** an installable PWA with a bottom tab bar, push notifications and an open-alert badge on the app icon. Gestures include pull to refresh, swiping alerts to finish or snooze them, and dragging sheets down to close. Back restores your scroll position. It also has a ⌘K command palette, light and dark themes, and an accessible table view for every chart.
- **Timeline and calendar:** a private ICS feed for Apple, Google or Outlook Calendar, with reminders.
- **Rules:** custom alerts, auto-filing and ignore lists, with a "test against my inbox" preview.
- **Inbox intelligence:** full-text search over every scanned email. Each email shows *why* it was classified, and you can teach Adminak when it's wrong. There's also a declutter view for noisy senders.
- **Automations:** authenticated webhooks to trigger scans, push emails in, read a summary or send the brief. These work from cron, Zapier, Make, n8n, Apple Shortcuts or Home Assistant.
- **Optional Claude AI:**
  - Double-checks emails the built-in engine is unsure about.
  - Writes your daily briefing in plain language.
  - Answers questions in **Ask Adminak**, citing source emails.

---

## Quick start (local)

Requires **Node.js 22+**.

```bash
cd adminak
npm install
cp .env.example .env          # optional, every value has a default
npm run build
npm start                     # http://localhost:8787
```

When the server starts for the first time, it prints a **one-time setup code**. Open `http://localhost:8787/setup` and enter that code. Then create your owner account and the address your alerts should go to.

Then either connect a mailbox (**Connections → Add**) or click **Load demo inbox**. The demo loads about 100 realistic sample emails plus a sample Capital One checking, savings and card account, so you can explore every screen first.

During development, run `npm run dev`. It starts the API with reload on port 8787 and the Vite dev server on 5173, which proxies the API.

---

## Deploy

Adminak is a single Node process plus one data directory. Put it somewhere always-on, so it can keep scanning and send scheduled emails. Use HTTPS, so cookies are `Secure` and push notifications work.

It runs on [Cloudflare Containers](#cloudflare-containers-akhielesh-com) for akhielesh.com. Docker, Railway, Fly and any VPS work too.

### Docker / Docker Compose

```bash
cd adminak
cp .env.example .env   # set APP_URL, ADMIN_EMAIL/ADMIN_PASSWORD, SMTP_* …
docker compose up -d
```

The image runs as a non-root user and keeps all state in `/data`. Compose mounts that as a named volume. It also has a health check on `/healthz`.

### Cloudflare Containers (akhielesh.com)

This is how `akhielesh.com/adminak` runs. The same Docker image runs inside a Cloudflare Container, started and kept awake by a small Worker (`worker/index.ts`, configured in `wrangler.jsonc`).

```
browser ─▶ akhielesh.com Worker ─(service binding)─▶ adminak Worker ─▶ Container (this image)
                                                           ▲                 │
                                                           └── R2 bucket ◀───┘  database + key, via http://backup.internal
```

**Why there is a backup store.** A container's disk is wiped whenever it restarts, but Adminak keeps its SQLite database and encryption key on disk. With `BACKUP_URL` set (the Worker sets it), Adminak:

- restores the database and `secret.key` from R2 **before** it opens anything, and verifies the copy with SQLite's integrity check;
- uploads a consistent snapshot about once a minute, only when something changed, and one last time when the container is told to stop;
- **refuses to start** if it cannot tell whether a copy exists (store unreachable, a 404 that did not come from the store, a damaged copy). It never starts empty over a good copy, and it never uploads until the restore has finished.

The container reaches R2 through the Worker's own binding, at a made-up hostname, so no R2 keys or other credentials exist anywhere. The generated `APP_SECRET` is backed up next to the database. Set your own `APP_SECRET` as a Worker secret instead if you prefer; it is then not stored in R2.

R2 also keeps one dated copy per day (`daily/YYYY-MM-DD.db.gz`) for the last 14 days.

**One-time setup**

1. The R2 bucket: `npx wrangler r2 bucket create adminak-backup` (already done for akhielesh.com).
2. Cloudflare dashboard → Workers & Pages → Create → Import a repository → `Akhielesh/Akhielesh`. Name it `adminak`, set the **root directory** to `adminak`, and keep the deploy command `npx wrangler deploy`. Workers Builds builds the image from the Dockerfile and rolls it out on every push to `main`.
3. Settings (optional) are Worker variables and secrets named exactly like the environment variables above: `SMTP_*`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `NOTIFY_EMAIL`, `ANTHROPIC_API_KEY` and so on. None is required to start.
4. The `akhielesh.com` Worker already points `/adminak` at this one (service binding `ADMINAK`). Open `https://akhielesh.com/adminak/healthz` to confirm; the first request after a deploy can take a few seconds while the container starts and restores.

Containers need the Workers Paid plan. The `basic` instance runs all day (the cron wakes it every 10 minutes, `sleepAfter` is 30 minutes), which is a few dollars a month on top of the plan. For a console you only open now and then, remove the `triggers.crons` entry in `wrangler.jsonc`: the container then sleeps when idle, and mailbox scans, alerts and reports only run while it is awake.

**Rolling back a bad write.** The latest copy is `adminak.db.gz`; older ones are under `daily/`. Stop the container first (dashboard → Containers → `adminak` → stop). It uploads a final copy as it stops, so replace the object only after it has exited:

```bash
npx wrangler r2 object get adminak-backup/daily/2026-10-18.db.gz --file old.db.gz --remote
npx wrangler r2 object put adminak-backup/adminak.db.gz --file old.db.gz --remote
```

The next request starts a fresh container, which restores that copy.

**Limits.** One instance only (`max_instances: 1`); two containers must never share a backup. A change made in the last minute can be lost if the container is killed instead of stopped. Backup objects are limited to 64 MiB compressed; the System page shows the `backup` job and any error.

### Railway

1. Create a service from this repository and set **Root Directory** to `/adminak`. Railway detects the Dockerfile automatically. Set the health check path to `/healthz`.
2. Add a **volume** mounted at `/data`. Without one, data resets on every deploy.
3. Set the variable `RAILWAY_RUN_UID=0`. Railway mounts volumes as root, and the image otherwise runs as an unprivileged user that can't write to it.
4. Generate a domain and set the variables:
   - `APP_URL=https://<your-domain>`
   - `TRUST_PROXY=true`
   - `PORT=8787` (or point the domain at the port you pick)
   - `NOTIFY_EMAIL`
   - `SMTP_*`
   - optionally `ADMIN_EMAIL` and `ADMIN_PASSWORD`, `APP_SECRET`, `GOOGLE_*` and `ANTHROPIC_API_KEY`

   Without `ADMIN_*`, open `/setup` and use the one-time setup code from the deploy logs.

Fly.io, Render and any VPS work the same way: Dockerfile, a persistent volume at `/data`, and `TRUST_PROXY=true` behind a proxy.

> **Back up `/data`.** It contains `adminak.db` and, if you didn't set `APP_SECRET`, the generated `secret.key` that encrypts your mailbox credentials.

---

## Configuration

All configuration is through environment variables (see [`.env.example`](.env.example)). Everything else is configured in the app under **Settings** and **Notifications**.

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public URL. Used in email links, the OAuth redirect and the CSRF origin check. It may include a path (`https://akhielesh.com/adminak`): the whole console is then served under that prefix, and `/healthz` stays at the root. |
| `SITE_ANALYTICS` | Name of the website around the console, e.g. `akhielesh.com`. Turns on the **Site analytics** page (`/site`), which reads `<console>/api/site/*`. That website answers those requests itself, from its own database, after asking the console whether the session is signed in (in [`akhieleshpersonalwebsite`](https://github.com/Akhielesh/Akhieleshpersonalwebsite): `functions/adminak/api/site/`). Leave it unset anywhere else. |
| `PORT` / `HOST` | Listen address (default `0.0.0.0:8787`). |
| `DATA_DIR` | Where the database, keys and email outbox live (default `./data`; `/data` in Docker). |
| `APP_SECRET` | 32+ random characters used to encrypt stored credentials. Auto-generated if unset. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Create the owner on first boot instead of using the setup code. |
| `TRUST_PROXY` | `true` behind Railway, Fly, Render, Nginx or Cloudflare, so client IPs are correct. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Enable one-click Gmail. |
| `TELLER_APPLICATION_ID`, `TELLER_ENVIRONMENT` | Enable one-tap bank linking (Capital One and ~5,000 US banks) through [Teller](https://teller.io). Environment: `sandbox`, `development` (real banks, free for up to 100 connections) or `production`. |
| `TELLER_CERTIFICATE`, `TELLER_PRIVATE_KEY` | The client certificate and key Teller issues to your app (PEM text, PEM with `\n` escapes, or base64 of the PEM). `TELLER_CERTIFICATE_FILE` / `TELLER_PRIVATE_KEY_FILE` take file paths instead. Not needed in `sandbox`. |
| `SIMPLEFIN_HOSTS` | Hosts a SimpleFIN setup token may point at (default `bridge.simplefin.org,beta-bridge.simplefin.org`). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outgoing email. |
| `NOTIFY_EMAIL` | Default address for alerts and reports. |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Optional Claude features (default model `claude-opus-5-5`). |
| `SYNC_INTERVAL_MINUTES` | Default scan interval (also editable in Settings). |
| `BACKUP_URL`, `BACKUP_INTERVAL_SECONDS` | Off-disk copy of the database for hosts that wipe the disk on restart; see [Cloudflare Containers](#cloudflare-containers-akhielesh-com). Leave unset elsewhere. |

---

## Connecting mail

### Gmail, one click (Gmail API)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and **enable the Gmail API**.
2. Configure the **OAuth consent screen**: External, with your own email as a test user.
3. Create an **OAuth client ID** of type *Web application*, with this authorized redirect URI:
   `https://<your APP_URL>/api/accounts/google/callback`
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and restart. Then go to **Connections → Add → Gmail**.

On the Google screen you can choose to let Adminak:

- **send** your alerts from that Gmail (`gmail.send`), so no SMTP is needed;
- **label** classified mail in Gmail (`gmail.modify`), with labels like `Adminak/Subscriptions`.

Otherwise it uses read-only access.

> **Important:** while the consent screen's publishing status is **Testing**, Google expires refresh tokens after **7 days**. Gmail would then disconnect every week. For personal use, set the status to **In production**. You'll see a "Google hasn't verified this app" warning when connecting. Choose *Advanced → continue*. Verification is only needed if you share the app with more than 100 users.

Adminak syncs incrementally through the Gmail History API, so only new mail is fetched each time. On first connect it imports your history (default 120 days, configurable).

### iCloud, Outlook, Yahoo, Fastmail, Zoho, Proton Bridge, any IMAP

Go to **Connections → Add → iCloud, Outlook, Yahoo, Fastmail, any IMAP**, pick your provider and paste an **app password**. Each preset includes instructions for creating one. Gmail also works over IMAP with an app password if you'd rather not create a Google Cloud project. **Test** checks the connection and lists your folders before you connect.

### Anything else: the automation inbox

POST emails to `/api/hooks/ingest`, as JSON or as raw `message/rfc822`. For example, a Gmail filter that forwards to a Zapier or Make webhook can feed Adminak from any account.

Connect as many mailboxes as you like. Each one syncs on its own, and every email from every inbox lands in the same subscriptions, bills, spending and timeline.

---

## Connecting your bank (Capital One first)

Everything is read-only, and Adminak never sees a bank password. You can use any of three routes, or mix them:

### 1. Capital One (and ~5,000 US banks), one tap via Teller

Capital One has no personal API keys. [Teller](https://teller.io) is a read-only bank API with a free development tier (up to 100 live connections), so it suits a personal console.

1. Sign up at teller.io and create an application. Copy the **Application ID**.
2. Download the app's **certificate** and **private key** from the Teller dashboard.
3. Set `TELLER_APPLICATION_ID`, `TELLER_ENVIRONMENT=development`, `TELLER_CERTIFICATE` and `TELLER_PRIVATE_KEY` (on Cloudflare or Railway, the base64 of each PEM is the safest way to paste a multi-line key; on Cloudflare make them secrets). Then redeploy.
4. Go to **Connections → Add → Capital One**. You sign in to Capital One inside Teller Connect's window. Adminak gets a read-only access token, stores it encrypted, and pulls a year of transactions and current balances.

Banks refresh every 6 hours (configurable under **Notifications → Bank & card alerts**). If a link expires, the connection shows **Reconnect** and you get an alert.

### 2. Any bank via SimpleFIN Bridge

[SimpleFIN Bridge](https://beta-bridge.simplefin.org/) costs about $15 a year and links Capital One and most US banks and credit unions. Connect your banks there, create a **setup token**, then paste it under **Connections → Add → Any bank via SimpleFIN**. The token works only once. Adminak exchanges it for read-only access credentials and encrypts them. The token must point at a host in `SIMPLEFIN_HOSTS`.

### 3. Statement files: no setup at all

Download transactions from your bank's website and drop the file under **Connections → Add → Statement file**:

- **Capital One:** sign in, open the account, choose *Download transactions*, then *CSV*. Card and 360 checking/savings formats are both recognised.
- **OFX / QFX / QBO** downloads from any bank. These are the "Quicken" or "Web Connect" formats.
- **Chase, Amex, Discover, Citi, Apple Card, Bank of America and Wells Fargo** CSVs.
- **Any other CSV.** Adminak guesses the columns and shows a preview you can correct.

Re-importing an overlapping file never creates duplicates.

### How bank data is used

- **Merchants are cleaned up.** `SQ *BLUE BOTTLE COFFEE BROOKLYN NY` becomes *Blue Bottle Coffee*. Each transaction is categorised from the vendor directory, the bank's own category and keywords. With AI on, Claude categorises merchants the rules can't place. It only sees the merchant names.
- **Receipts are matched.** An email receipt or card alert is matched to the bank transaction for the same purchase (same amount, posted a few days later, same merchant). The bank row is what counts, and the receipt lends it its vendor, subscription and bill.
- **Card payments and transfers are excluded.** A checking-to-card payment, the card's "payment, thank you", moving money to savings and Zelle/Venmo transfers are never spending or income.
- **Recurring charges become subscriptions.** Charges with no receipt in your mail (a gym, an app billed to the card) are found from their schedule and tracked as subscriptions.
- **Alerts** cover large transactions, bank fees, likely double charges, low balances and high card utilization.
- **You can recategorise anything.** Choose *Always for this merchant* to make a rule that applies to past and future transactions. A refresh never overwrites your choice.

Removing a bank deletes its accounts and transactions. Email receipts that were matched to them count on their own again.

---

## Getting updates in your personal email

**Notifications → Channels** starts with your personal email.

- **SMTP:** set `SMTP_*`. Works with Gmail (app password, `smtp.gmail.com:465`), iCloud (`smtp.mail.me.com:587`, `SMTP_SECURE=false`), Fastmail, Resend, Postmark, SES or SendGrid.
- **Gmail API:** connect a Gmail mailbox with "Send my alerts" checked.
- **Neither?** Emails are saved to `DATA_DIR/outbox/` so nothing is lost. The Notifications page shows a warning until delivery is set up.

Other channels:

- **Web push:** use "Enable push on this device". On iPhone, add Adminak to your Home Screen first.
- **ntfy**, **Slack**, **Discord** and **Telegram**.
- **Signed webhooks:** each request carries an `X-Adminak-Signature: sha256=<HMAC>` header.

For each channel you can choose:

- the minimum severity for instant alerts;
- whether it gets the daily brief, weekly report, monthly report and system messages.

Under **Schedule** you set:

- quiet hours (critical alerts still come through);
- the times of the daily brief, the weekly review (pick the day) and the monthly report;
- how many days ahead to remind you about renewals, trials and bills;
- the large-transaction threshold.

**Alert types** lets you turn any of the ~45 alert types off or change their severity. **Emails** previews every template with sample data on phone and desktop widths, plus its plain-text version.

---

## Automations & calendar

**Connections → Automations** shows your automation token. It's encrypted at rest, and you can reveal, copy or rotate it. Every hook uses `Authorization: Bearer $ADMINAK_TOKEN`:

```bash
# Trigger a scan now (add ?wait=1 to wait for results)
curl -X POST https://adminak.example.com/api/hooks/scan -H "Authorization: Bearer $ADMINAK_TOKEN"

# Push an email in
curl -X POST https://adminak.example.com/api/hooks/ingest -H "Authorization: Bearer $ADMINAK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"from":"Netflix <info@account.netflix.com>","subject":"Your membership renews soon","text":"Renews Oct 12 for $22.99."}'

# Summary JSON for widgets and dashboards
curl https://adminak.example.com/api/hooks/summary -H "Authorization: Bearer $ADMINAK_TOKEN"

# Send the daily brief now
curl -X POST https://adminak.example.com/api/hooks/digest -H "Authorization: Bearer $ADMINAK_TOKEN"
```

**Timeline → Put this in your calendar** subscribes Apple, Google or Outlook Calendar to a private ICS feed. The feed covers renewals, bills, flights, stays, interviews, deadlines and deliveries, each with alarms.

---

## AI (optional)

Set `ANTHROPIC_API_KEY` to turn on Claude features (see Settings → AI):

- **Smart review:** emails the built-in engine is unsure about get a second opinion. You can also choose "all important emails". A daily call limit keeps costs predictable.
- **Briefing:** a plain-language summary on the dashboard and in the daily brief.
- **Ask Adminak:** questions like "which subscriptions went up in price?" or "when is my next flight?", answered with cited emails.

For each email Claude reviews, Adminak sends the sender, subject and up to about 8,000 characters of text. Verification codes are already redacted at that point. Without a key, everything still works: briefings are rule-based and Ask uses full-text search.

---

## Security model

Adminak can see your mail, so it's built to be locked down:

- **One owner account.** Passwords are hashed with scrypt. Sessions are server-side with HttpOnly, SameSite cookies. You can review and revoke sessions.
- **TOTP two-factor sign-in** with one-time recovery codes. You also get emailed when a sign-in comes from a new IP.
- **Encryption at rest:** mailbox passwords, OAuth tokens, bank access tokens, channel secrets and automation tokens use AES-256-GCM.
- **Bank links are read-only.** Teller calls use mutual TLS with your app's certificate. A SimpleFIN setup token can only point at an allow-listed https host, so a pasted token can't make the server call anything else.
- **CSRF protection:** a required custom header plus an Origin check.
- **Strict headers:** a strict Content-Security-Policy, HSTS over HTTPS, and `frame-ancestors 'none'`. Teller Connect's script and frame (`teller.io`) are allowed only when Teller is configured.
- **Rate limiting** on sign-in, hooks and the calendar feed.
- **CSV exports are escaped** against formula injection.
- **Untrusted content stays data:** email content is never rendered as HTML in the dashboard. AI prompts treat email text as untrusted data.
- **Audit log** of sign-ins, connections, exports and settings changes.

Recovery uses the server CLI:

```bash
npm run cli -- reset-password   # prompts for a new owner password and signs out all sessions
npm run cli -- disable-2fa
npm run cli -- setup-code       # print the one-time setup code (before an owner exists)
```

In Docker, run the built CLI instead: `docker compose exec -it adminak node dist/server/cli.js reset-password`.

---

## Your data

- **Settings → Data:** export everything as JSON, or individual CSVs for subscriptions, transactions, bills, alerts, emails and insights. You can also delete stored email text, or all analysed data.
- **Settings → General:** choose whether to keep email text at all, and for how long (extracted facts are kept). You can also list senders to never analyse.
- **Disconnecting a mailbox** deletes its emails and everything derived from them. **Removing a bank** deletes its accounts and transactions.
- **Exports** include bank accounts and every transaction's source, account and matched receipt.

---

## How it works

```
mailboxes ──► ingest (Gmail API · IMAP · webhook) ──► analyze (classify + extract) ──► materialize
                                                                                         │
             subscriptions · bills · charges · insights · alerts ◄───────────────────────┘
                                           │
        scheduler ──► reminders · dispatch (email/push/…) · digests/reports · AI review · retention
                                           │
                     React PWA dashboard ◄─┴─► REST API (Hono) · ICS feed · automation hooks
```

- **Server:** Node 22, Hono, better-sqlite3 (WAL with FTS5 search) and Zod. Database changes ship as versioned migrations.
- **Analysis engine:**
  - About 230 known vendors and an explainable weighted classifier (15 categories, ~60 subtypes).
  - Extractors for money in several currencies, dates (time-zone and DST safe), billing cycles, plans, payment methods, orders and tracking, travel and career details.
  - Subscriptions are rebuilt from their events no matter what order the emails arrive in. Your edits always win.
- **Web:** React 19, React Router, TanStack Query and Tailwind v4, installable as a PWA with a service worker for push.

```bash
npm run typecheck   # server + web
npm test            # analyzer fixtures + API end-to-end tests
npm run build       # web → dist/web, server → dist/server
```

---

## Troubleshooting

- **No emails are arriving.** Notifications shows whether delivery uses SMTP, the Gmail API or the local outbox. Use **Test** on a channel and check **Log**.
- **Gmail disconnects every week.** Your OAuth consent screen is still in *Testing*. Publish it (see above).
- **IMAP "authentication failed".** Use an app password, not your main password, and make sure IMAP is enabled with your provider.
- **Push doesn't work on iPhone.** Add Adminak to your Home Screen, open it from there, then enable push. Push requires HTTPS.
- **Wrong due dates or times.** Set your time zone in Settings → General.
