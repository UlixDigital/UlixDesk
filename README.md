# UlixDesk

UlixDesk is Ulix Digital's internal time-tracking app. The product follows the same shape as Hubstaff: a directory of clients, then projects, then time tracked against that work.

This repository contains **Slice 1: Clients**, **Slice 2: Projects**, **Slice 3: Timesheets**, **Slice 4: the Chrome extension timer**, and **Slice 5: go-live foundations** (staff login, PostgreSQL, and the staging/production stack). Staff sign in with an email and a password. There is no public signup and no client login.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Node.js 22.5 or newer (`engines` and `.nvmrc`)
- Tailwind CSS 4
- Prisma 6 + PostgreSQL 16

## Run locally

From the repository root, with Docker available:

```bash
npm install
cp .env.example .env
npm run db:up
npx prisma migrate deploy
npm run user:bootstrap
npm run dev
```

`npm run db:up` starts Postgres from `docker-compose.yml` and publishes it on `127.0.0.1:5432` only. The first start also creates `ulixdesk_test` and `ulixdesk_e2e`, so unit tests and Playwright do not use the dev database.

`npm run dev` listens on `127.0.0.1` only. Open [http://127.0.0.1:3000/login](http://127.0.0.1:3000/login). Copy `.env.example` to `.env` (`.env` is not committed). The local bootstrap owner is `owner@ulix.local` / `local-owner-password`. When `ULIXDESK_ENVIRONMENT=development`, bootstrap also creates a manager, `manager@ulix.local` / `local-manager-password`, if that email is free. Those are local defaults, not production secrets. Staging and production do not create the manager. After you sign in as the owner, change that password under Extension access, then remove `ULIXDESK_BOOTSTRAP_PASSWORD` from `.env` if this database will keep being used. Clients are at [http://127.0.0.1:3000/clients](http://127.0.0.1:3000/clients), projects at `/projects`, timesheets at `/timesheets`, Planner at `/planner` for every signed-in role, reports at `/reports` (including time edits at `/reports/manual-time-edits`), invoices at `/invoices` for owners and admins, extension tokens and the password form at `/settings`, and the team page at `/team` for owners and admins.

Invoice bank account numbers are not in git. The saved default uses placeholders. To load them once, copy `secrets/invoice-bank-details.example.txt` to `secrets/invoice-bank-details.txt` (gitignored), replace the placeholders, and run `npm run invoice:seed-bank`. Lines that start with `#` are comments in that seed file and are not saved. On the invoice settings form, a line that starts with `#` is kept and printed. Blank lines at the start and end of the seed file are trimmed. That updates the workspace row only. It does not print the file. Issuing, voiding, payments, the client link, and email are described in [docs/INVOICES.md](docs/INVOICES.md). Client invoice and aging reports are at `/reports/client-invoices` and `/reports/invoice-aging` for owners and admins.

Pay invoice stays off until both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are set. With both set, an unpaid invoice that still has a balance shows **Pay invoice** on its client page (`/v/...`) and a pay link in the invoice email. Checkout charges that balance in the invoice currency, by card, and Ulix absorbs the Stripe fee. Link is hidden. Apple Pay and Google Pay stay on with card; they can only be turned off in the Stripe Dashboard payment method settings. A Stripe payment is listed on the invoice as **Paid via Stripe** with the payment reference. Managers still do not see invoice amounts. Leave either Stripe secret blank and the button stays hidden, the pay route answers 404, and `/api/stripe/webhook` answers 503.

A new database starts empty. To copy a Phase 1 SQLite file after the owner exists, see [docs/DEPLOY.md](docs/DEPLOY.md). `npm run import:sqlite -- --from <path> --dry-run` prints counts and writes nothing.

`npm run user:bootstrap` creates that owner only when the database has no users. It does not print the password. See [docs/DEPLOY.md](docs/DEPLOY.md) for staging, production, and a local run of the full Caddy stack.

To wipe the dev database and reapply migrations:

```bash
npx prisma migrate reset --force
npm run user:bootstrap
```

## Checks

```bash
npm test
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm test` runs Vitest against `ulixdesk_test`. `npm run typecheck` checks the app and the extension. `npm run test:e2e` runs Playwright in Chromium against `ulixdesk_e2e` on [http://127.0.0.1:3100](http://127.0.0.1:3100). It resets that database, creates the e2e owner (`owner@ulix.test` / `e2e-password-10`), and does not reuse a server that is already running. It does not read the dev database. The extension test loads the unpacked build in headed Chromium and is skipped when `CI` is set. Chrome's permission dialog is outside the page, so that test needs a display plus `xdotool` and `ffmpeg` to click Allow.

## What shipped in Slice 1

- Create a client. Name is required. Address, phone, and emails are optional.
- Edit those fields.
- Archive and restore, with Active and Archived tabs. Archive keeps the row and sets `archivedAt`. The UI has no delete control.
- Search by name within the current tab. Tab counts stay the unfiltered totals.
- Empty states for no clients, no active clients while archives exist, no archived clients, and no search matches.
- Server-side validation, including a required name.

Emails are stored in a related table. The form edits them as chips.

## What shipped in Slice 2

- Create and edit a project. Name is required. Description is optional. Billable defaults to on.
- Optionally link one client. The picker lists active clients only. A project keeps its link if that client is archived later, and the list and the form show an Archived badge. Changing the client still cannot pick an archived client.
- Archive and restore, with Active and Archived tabs and the same confirmation as clients. The UI has no delete control.
- Search by project name and filter by client. Tab counts stay the unfiltered Active and Archived totals, and the count text uses the same pluralization helper as clients.
- A client's edit page lists that client's projects, with a link to each one.

## What shipped in Slice 3

- Manual time entries. Project is required, and new entries can only use an active project. Billable starts from the project's billable setting and can be changed for that entry. Note is optional. Line breaks in a note are stored as LF, so a 2000-character note can include Windows line breaks.
- When To is earlier than From, the entry ends at that time on the next day. A short roll says “Ends the next day.” A roll longer than 12 hours warns beside the duration, for example “This entry is 23h long and ends the next day. Check the times.” The hours in that sentence are the real duration. Saving is still allowed. Equal From and To, with no later end date, is rejected with “End time must be after the start time.” A deliberate 24-hour entry uses an explicit end date, such as 09:00 through 09:00 the next day. An explicit end date on an existing entry is kept. The end still cannot be in the future, including an overnight end that has not happened yet, and an entry still cannot be longer than 24 hours. A fall-back day can cross that limit as a same-day range, as a rolled To that is earlier than From, or as an explicit next midnight. A local time that does not exist during spring forward is rejected, including when the rolled end lands in the gap. A failed save keeps the project, client, times, note, and billable values on the form. The project and client selects stay on the chosen option, including after a failed create.
- Overlapping entries show a warning and are still saved.
- A header timer. The running entry is stored on the server, so a reload keeps it. Only one timer can run. The project chosen in the header stays selected after start and stop. If that project is archived, the select clears and says “That project is no longer active. Choose another project.” Stop saves a timer-sourced entry at once and shows the stopped time with a notes box; **Save and exit** adds the note to that entry. The Start bar comes back after that, and Start always makes a new entry. If the note cannot be saved, the text stays in the browser until it is. Stopping in under a second leaves the timer running. A timer that runs longer than 24 hours is saved as exactly 24 hours from the start; the extra time is discarded. The header clock and the daily Running row share one timer.
- Daily and weekly timesheets. The week is Monday through Sunday. Both views filter by project and client, and totals follow those filters. Completed time that crosses local midnight is split across the two days. Those days say “Continues into the next day” and “Continues from the previous day.” The daily view also lists a running timer, with a “Running” badge, a live elapsed time, and an Open link to that entry. The running row stays out of the entry count and the duration total. The weekly view stays completed time only. Edit any completed entry. Delete is permanent, after a confirmation. Deleting the running timer leaves it running and says “Stop the timer before deleting this entry.”
- Times display in the browser's timezone and are stored in UTC. The browser writes that timezone into the `ulixdesk-timezone` cookie before the timesheet renders dates, so the server and the browser format the same zone.
- Project and client edit pages show completed tracked time. A running timer is not included until it is stopped. Time stays on the project, so it follows the project if the client link changes.
- `TimeEntry.userId` is null for every row today. `RunningTimer.id` is `"workspace"`. Adding accounts later means filling `userId` and using the user's id as the timer row id. The start, end, and duration columns stay as they are.

A timer can still cross midnight. Editing an entry whose end is on another date shows that end date.

## Chrome extension

The extension is Manifest V3 and lives in `extension/`. It talks to whatever server URL you save (http or https), so the same build can point at localhost today and at dev, staging, or prod later. It is not published to the Chrome Web Store.

Signed-in staff download the current build from Settings. The Docker image runs `npm run build:extension` and stores the zip, so there is no separate upload. `GET /api/extension/download` sends that zip to any signed-in role. The download writes `default-server.json` from `ULIXDESK_PUBLIC_ORIGIN`, so a staging download opens on staging and a production download opens on production. Without a session it redirects to sign-in. `GET /api/extension/version` is public and returns the built version and date plus the release metadata described under [Extension version and updates](#extension-version-and-updates). The install guide is public at `/help/extension`, and the same words are `INSTALL.txt` inside the zip.

The Chrome `version` is the extension release version from `extension/release.json` plus a build number, four integers from 0 to 65535. Release `0.2.0` and build `42` become `0.2.0.42`. The build number is `ULIXDESK_BUILD_NUMBER`, then `GITHUB_RUN_NUMBER`, then `git rev-list --count HEAD`, then `0`. `version_name` adds the short commit SHA when `ULIXDESK_COMMIT`, `GITHUB_SHA`, or git can provide one. A number above 65535 is clamped. To release a new version, follow [extension/README.md](extension/README.md#release-a-new-version).

Build the unpacked folder and the zip locally:

```bash
npm run build:extension
```

That writes `extension/dist`, `extension/ulixdesk-extension.zip`, and `extension/extension-build.json`. None of them is committed. Settings says the download isn't built yet until that command has been run.

Load it in Chrome:

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Choose Load unpacked and select the `extension/dist` folder.

Sign in:

1. Click the toolbar button.
2. A zip downloaded from the app already points at that server. A local unpacked build leaves the server blank. **Use production** selects `https://desk.ulixdigital.com`, **Use staging** selects `https://staging.desk.ulixdigital.com`, and **Custom server** takes an origin such as `http://127.0.0.1:3000`.
3. Enter the UlixDesk email and password, then choose **Sign in**.
4. Chrome asks for permission to talk to that server. Choose Allow. The extension requests only that origin.
5. The popup shows the person's name and email. **Sign out** revokes that sign-in.

The password is not stored. `chrome.storage.local` keeps the server URL, a short-lived access token, a refresh token, when the access token expires, and the name and email. It is not stored in Chrome sync, and the extension does not write it to the console.

To point a local build at your machine, choose **Custom server** and use `http://127.0.0.1:3000` (or the port `npm run dev` is using). See [extension/README.md](extension/README.md).

An access token is still available under Extension access, as an advanced fallback. Open the extension options, paste the token, choose Save, Grant permission, and Test connection. Saving a token there replaces a popup sign-in on that browser.

The unpacked manifest includes a public `key`, so Chrome assigns the same extension id on every computer: `cjlaoflbipaehclleojofopapalhiooe`. That id is already in `.env` as `ULIXDESK_EXTENSION_IDS`. To confirm it, open `chrome://extensions`, turn on Developer mode, and read the ID under the extension name. For any other build, put that id in `ULIXDESK_EXTENSION_IDS` (comma-separated if more than one).

The public key is not a secret. It only keeps the unpacked id stable, so one `ULIXDESK_EXTENSION_IDS` value works everywhere. CORS still requires a valid access token. Someone who copies the public key into another unpacked extension can pass the CORS check, and still cannot authenticate without a token. Do not commit a private key. A later Chrome Web Store publish needs its own private key, kept out of this repo. That store id will be different, and it has to be added to `ULIXDESK_EXTENSION_IDS`.

## Extension API

`GET /api/projects`, `GET /api/timer`, `POST /api/timer/start`, `POST /api/timer/stop`, `POST /api/timer/note`, and `POST /api/timer/heartbeat` accept `Authorization: Bearer <token>`. Responses are JSON. Times are UTC ISO-8601 strings. Successful and error responses send `Cache-Control: no-store`.

A valid token skips the origin and host checks. The extension can call the API from `chrome-extension://<id>` when that id is listed in `ULIXDESK_EXTENSION_IDS`. An `Authorization` header that is not a bearer token gets `401` `{ "error": "Send a Bearer access token.", "code": "BEARER_REQUIRED" }`. An unknown or revoked token gets `401` `{ "error": "That access token is invalid or has been revoked.", "code": "TOKEN_INVALID" }` and does not fall through to the same-origin rules. A bad token does not update last used. A valid token updates last used, and at most once a minute.

Requests with no `Authorization` header keep the same-origin rules. `POST /api/timer/start`, `POST /api/timer/stop`, `POST /api/timer/note`, and `POST /api/timer/heartbeat` require `Content-Type: application/json` (`415` `{ "error": "Content-Type must be application/json.", "code": "UNSUPPORTED_MEDIA_TYPE" }` otherwise), including when a token is sent. A request with an `Origin` header is accepted when that origin is this app. `localhost`, `127.0.0.1`, and `::1` on that same port count as the same origin, so a call through `http://127.0.0.1:3000` is accepted when the app is also on port 3000. Node reports an IPv6 hostname as `[::1]`; that bracketed form is treated as `::1`. Any other origin gets `403` `{ "error": "This origin can't control the timer.", "code": "ORIGIN_FORBIDDEN" }`. Requests with no `Origin` header are still accepted, which covers local tools.

The host is trusted only when it is loopback (`localhost`, `127.0.0.1`, `::1`) or listed in `ULIXDESK_APP_HOSTS` (comma-separated host, host:port, or origin values, for example `desk.example.com,https://staging.example.com`). The same allowlist is applied by `src/middleware.ts` to every page, server action, and API route. An arbitrary `Host` is rejected with `403` and `"code": "HOST_FORBIDDEN"` even if `Origin` matches that host. Pages, server actions, and every other route, including `GET /api/projects`, return `{ "error": "This host isn't allowed to access UlixDesk.", "code": "HOST_FORBIDDEN" }`. `GET /api/timer`, `POST /api/timer/start`, `POST /api/timer/stop`, `POST /api/timer/note`, and `POST /api/timer/heartbeat` return `{ "error": "This host isn't allowed to control the timer.", "code": "HOST_FORBIDDEN" }`. That closes the DNS-rebinding hole where a page could point a public name at this server and send a matching Host and Origin, then call the create-token action and read the plaintext token. A request that sends `Authorization: Bearer <token>` to `GET /api/projects`, `GET /api/timer`, `POST /api/timer/start`, `POST /api/timer/stop`, `POST /api/timer/note`, or `POST /api/timer/heartbeat` is the only exception: middleware lets it through from any host, and the route still returns `401` for a bad token. `ULIXDESK_TIMER_ORIGINS` remains an extra origin allowlist for callers that do not send a token.

On OVH, set `ULIXDESK_APP_HOSTS` to each environment's public hostname before the process starts. Production might be `desk.example.com` and staging `staging.example.com`. Without that variable, the site answers only on loopback.

`GET /api/projects`, `GET /api/timer`, `POST /api/timer/start`, `POST /api/timer/stop`, `POST /api/timer/note`, `POST /api/timer/heartbeat`, `GET /api/extension/session`, `POST /api/extension/session`, `POST /api/extension/session/refresh`, and `POST /api/extension/session/revoke` answer CORS for chrome-extension origins whose id is in `ULIXDESK_EXTENSION_IDS`. Only these routes do. `OPTIONS` returns `204` with `Access-Control-Allow-Origin` set to that exact origin, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, and `Access-Control-Allow-Headers: Authorization, Content-Type, X-UlixDesk-Extension-Version`. `GET /api/extension/version` answers the same preflight. Other origins, including other `chrome-extension://` ids and `https://` websites, get `403` and no CORS headers. Actual responses echo an allowlisted extension origin the same way, including on `401` and `403`, so the extension can read the error. CORS is not opened to arbitrary web origins. Error JSON keeps the human `error` string and adds a `code`.

### Extension version and updates

The extension sends its version as `X-UlixDesk-Extension-Version`. `GET /api/extension/version` takes that header, or `?version=0.1.0`:

```json
{
  "available": true,
  "version": "0.2.0.42",
  "latestVersion": "0.2.0",
  "releasedAt": "2026-12-28T15:00:00.000Z",
  "graceDays": 3,
  "downloadUrl": "/api/extension/download",
  "serverTime": "2026-12-29T15:00:00.000Z",
  "clientVersion": "0.1.0",
  "status": "update_available",
  "expiresAt": "2026-12-31T15:00:00.000Z",
  "remainingHours": 48,
  "remainingDays": 2
}
```

The example leaves out `versionName`, `builtAt`, and `commit`. `status`, `expiresAt`, and `clientVersion` appear only when a readable version was sent. `status` is `up_to_date`, `update_available` (older, and before `expiresAt`), or `update_required` (older, from `expiresAt` on). Versions compare as `major.minor.patch`; a leading `v`, the Chrome build number, and a `-` or `+` suffix are ignored. When the zip has not been built the response is `404` with `available: false` and the same release fields.

Other API responses to a request that sends the header add `X-UlixDesk-Extension-Latest-Version` and `X-UlixDesk-Extension-Status`.

Once a version is `update_required`, `POST /api/timer/start` and `POST /api/todos` answer `426` with the fields above and `{ "error": "Update required — your extension (v0.1.0) is out of date. Install v0.2.0 to continue.", "code": "EXTENSION_UPDATE_REQUIRED" }`. `POST /api/timer/stop`, `POST /api/timer/note`, `POST /api/timer/heartbeat`, reads, and sign-in keep working, so a running timer is kept and can be saved. Requests without the header, including the web app's, are not affected. Builds from before `0.2.0` send no header, so the server never refuses them.

### `GET /api/projects`

Active projects for the picker, sorted by name.

```json
{
  "projects": [
    {
      "id": "clx",
      "name": "Website",
      "billable": true,
      "client": { "id": "cly", "name": "Acme" }
    }
  ]
}
```

`client` is `null` when the project has no client. Archived projects are omitted.

### `GET /api/timer`

The running timer, or `{ "timer": null }`.

```json
{
  "timer": {
    "id": "clz",
    "projectId": "clx",
    "projectName": "Website",
    "clientName": "Acme",
    "startedAt": "2026-10-09T15:00:00.000Z",
    "billable": true,
    "note": null,
    "source": "timer"
  }
}
```

`clientName` is `null` when the project has no client. Billable is copied from the project when the timer starts.

### `POST /api/timer/start`

```json
{ "projectId": "clx", "note": "optional" }
```

- `201` `{ "timer": { ...same shape as GET /api/timer } }`
- `400` `{ "error": "Choose a project.", "code": "PROJECT_REQUIRED" }` when `projectId` is blank
- `400` `{ "error": "Choose an active project.", "code": "PROJECT_ARCHIVED" }` when the project is archived
- `404` `{ "error": "That project no longer exists.", "code": "PROJECT_NOT_FOUND" }` when the project id is unknown
- `400` `{ "error": "Note must be 2000 characters or fewer.", "code": "NOTE_TOO_LONG" }`
- `400` `{ "error": "Send a JSON body with a project id.", "code": "INVALID_JSON" }` when the body is not a JSON object with a string `projectId`
- `409` `{ "error": "A timer is already running. Stop it before starting another.", "code": "ALREADY_RUNNING", "timer": { ... } }`
- `415` `{ "error": "Content-Type must be application/json.", "code": "UNSUPPORTED_MEDIA_TYPE" }`
- `403` `{ "error": "This origin can't control the timer.", "code": "ORIGIN_FORBIDDEN" }`
- `403` `{ "error": "This host isn't allowed to control the timer.", "code": "HOST_FORBIDDEN" }`

### `POST /api/timer/stop`

Send `Content-Type: application/json`. The same origin rule as start applies. `{}` stops the running timer. `{ "entryId": "clz" }` stops only that entry: repeating the request returns the saved entry again without moving its end, and it never stops a newer timer.

- `200`

```json
{
  "entry": {
    "id": "clz",
    "projectId": "clx",
    "projectName": "Website",
    "clientName": null,
    "startedAt": "2026-10-09T15:00:00.000Z",
    "endedAt": "2026-10-09T16:00:00.000Z",
    "durationMs": 3600000,
    "billable": true,
    "note": null,
    "source": "timer",
    "capped": false
  },
  "warnings": []
}
```

`warnings` can include `This timer ran longer than 24 hours, so the saved entry was capped at 24 hours.` and `This time overlaps another entry. You can still save it.` `capped` is true when the saved end is exactly 24 hours after the start.

- `404` `{ "error": "No timer is running.", "code": "NOT_RUNNING" }`
- `409` `{ "error": "Let the timer run for at least a second before stopping.", "code": "TOO_SHORT" }`

A manual stop still ends at the time of the request. If the Chrome extension heartbeat has already expired, the saved end is the heartbeat deadline below, not the click.

### `POST /api/timer/note`

The **Save and exit** step: sets the note on a stopped timer entry that belongs to the caller. The times do not change.

```json
{ "entryId": "clz", "note": "Fixed the header", "baseNote": "" }
```

All three are strings. `baseNote` is the note the entry had when the text was opened, so a note changed elsewhere is not overwritten.

- `200` `{ "entry": { ...same shape as stop } }`
- `400` `{ "code": "INVALID_JSON" }` when a field is missing, or `"NOTE_TOO_LONG"` over 2000 characters
- `404` `{ "code": "ENTRY_NOT_FOUND" }`
- `409` `{ "code": "NOTE_CONFLICT" }`, `"ALREADY_RUNNING"` while the entry is still running, or `"INVOICED_TIME"`

### `POST /api/timer/heartbeat`

No JSON fields. Send `Content-Type: application/json` and `{}`. The extension background sends this about every 30 seconds while a timer is running and Chrome is open, and again when a timer starts or the extension wakes with a timer already running.

- `200` `{ "timer": { ...same shape as GET /api/timer } }` while that person's timer is running. The server stores `lastHeartbeatAt`.
- `200` `{ "timer": null }` when no timer is running, or when the previous heartbeat is already older than the auto-stop timeout. A late heartbeat does not start the timer again.

Closing the Chrome profile stops the extension, so the heartbeats stop. The server then sets `endedAt` to `lastHeartbeatAt` plus the timeout. The default timeout is 600 seconds (10 minutes). Set `ULIXDESK_TIMER_HEARTBEAT_TIMEOUT_SECONDS` to a positive integer to override it. Leave it unset in staging and production.

Timers started only in the web app keep `lastHeartbeatAt` null and are not stopped by this. A timer the extension has heartbeated is stopped. The check runs about every 20 seconds, and also when a timer, timesheet, or dashboard read or write loads running timers, so the saved end does not wait for the next sweep.

The extension manifest already includes the `alarms` permission used for that heartbeat.

### Extension sign-in

`POST /api/extension/session` checks the email and password with the same Argon2id verifier and the same rate limit as the web sign-in form. The caller must be an allowlisted `chrome-extension://` origin. A trusted host is still required. There is no session cookie.

```json
{ "email": "owner@ulix.local", "password": "••••••••••" }
```

- `201` `{ "accessToken", "refreshToken", "accessExpiresAt", "refreshExpiresAt", "user": { "name", "email" } }`
- `400` `{ "error": "Enter your email.", "code": "EMAIL_REQUIRED" }`
- `400` `{ "error": "Enter a valid email.", "code": "EMAIL_INVALID" }`
- `400` `{ "error": "Enter your password.", "code": "PASSWORD_REQUIRED" }`
- `400` `{ "error": "The request body is not valid JSON.", "code": "INVALID_JSON" }`
- `401` `{ "error": "That email or password is incorrect.", "code": "INVALID_LOGIN" }`
- `403` `{ "error": "This account is deactivated. Ask an owner to restore it.", "code": "ACCOUNT_DEACTIVATED" }`
- `429` `{ "error": "Too many sign-in attempts. Wait 15 minutes and try again.", "code": "RATE_LIMITED" }`
- `415` `{ "error": "Content-Type must be application/json.", "code": "UNSUPPORTED_MEDIA_TYPE" }`
- `403` `{ "error": "This origin isn't allowed to access UlixDesk.", "code": "ORIGIN_FORBIDDEN" }`
- `403` `{ "error": "This host isn't allowed to access UlixDesk.", "code": "HOST_FORBIDDEN" }`

The access token lasts 15 minutes and is sent as `Authorization: Bearer` on the timer routes. The refresh token lasts 30 days from sign-in and does not get longer when it is used. `POST /api/extension/session/refresh` with `{ "refreshToken" }` returns a new pair and retires the old refresh token. Using the previous refresh token again, after 60 seconds, revokes that sign-in (`401` `{ "error": "This sign-in was used somewhere else, so it was revoked. Sign in again.", "code": "REFRESH_REUSED" }`). An unknown, expired, or revoked refresh token is `401` `{ "error": "This sign-in is no longer valid. Sign in again.", "code": "REFRESH_INVALID" }`. A missing refresh token uses that same code with `{ "error": "Send the refresh token." }`.

`POST /api/extension/session/revoke` with `{ "refreshToken" }` signs that browser out. `GET /api/extension/session` with the access token returns `{ "user": { "name", "email" } }`.

Changing the password revokes every extension sign-in and every manual access token, and signs out the person's other web browsers. The browser that changed the password stays signed in. Deactivating the account does the same. Setting a password from a set-password link revokes extension sign-ins and access tokens too.

## What shipped in Slice 4

- Extension access tokens. Settings creates a named token, shows the plaintext once, and stores a SHA-256 hash. The list shows name, created, last used, and Active or Revoked. Revoke keeps the row and stops the token.
- Bearer auth on the timer API and `GET /api/projects`, plus CORS for `chrome-extension://` origins. An untrusted Host is rejected. Slice 5 ties each token to a user. A call with no bearer token needs a session cookie after the same origin checks.
- A Chrome extension popup: project picker, optional note, Start and Stop, a notes box with **Save and exit** after Stop, live elapsed time, and the running project and client. After this popup starts the timer, the status line says “Timer running”. Opening the popup while a timer is already running, including one started in the web app, says “A timer is already running.” If the last chosen project is archived and no active projects remain, the popup says “No active projects”. The toolbar badge shows a dot under one minute and elapsed minutes after that. Opening the popup refreshes the badge, and `chrome.alarms` checks about once a minute. The access token stays in `chrome.storage.local` on that computer.
- Options for the server URL and token, Grant permission for that origin, and Test connection. The last chosen project is remembered. Host access is an optional permission requested for the saved origin only. There is no `<all_urls>` permission.

A click on Add client, Add project, Add time, or the header timer before hydration posts the server action. An archived project id in the header is cleared after the notice is shown, so a reload does not repeat “That project is no longer active. Choose another project.”

## What shipped in Slice 5

- Staff login with Argon2id passwords, server-side sessions, logout, and login rate limits. Owners and admins manage clients, projects, and the team. Members track their own time. Each person has their own running timer.
- Team page: add a person, copy a one-time set-password link, reset that link, change a role, and deactivate or restore.
- Extension tokens belong to the signed-in user. PostgreSQL replaces SQLite. The production image, Caddy, backups, and GitHub workflows are described in [docs/DEPLOY.md](docs/DEPLOY.md).
- The extension popup says “That project no longer exists. Choose another project.” when the server returns `PROJECT_NOT_FOUND`. `GET /api/projects` says “This origin isn't allowed to access UlixDesk.” for a forbidden origin. Invalid JSON on timer start uses the `INVALID_JSON` code. `http://[::1]:3000` counts as the same origin as the other loopback names on that port.

## What shipped in Slice 6

- The extension popup signs in with an email and password. The server defaults to production, with Use staging and a custom server for a local or staging origin. Chrome's optional host permission is requested from the Sign in click.
- Each sign-in is a hashed access token (15 minutes) plus a rotating refresh token (30 days). Sign out, a password change, and deactivation revoke it. Extension access lists the device, when it was created, and when it was last used, and can revoke one.
- Access tokens stay on that page as an advanced fallback. Changing the password revokes them, the same as extension sign-ins.
- Stopping a timer before one second returns `TOO_SHORT`. Expired and idle web sessions are removed with `deleteMany`. A wrong current password is rate-limited, and a password change signs out the other web sessions.

## What shipped in Slice 7

- Ulix logo in the sidebar, on sign-in and set-password, and in the extension popup. The favicon and the extension icons use the mark.
- Primary buttons use a darkened blue so white text stays at least 4.5:1. Deep indigo is the hover, active, and focus colour.
- After Chrome grants host access, a failed token refresh shows that error and Try again, instead of staying on Permission needed.
- A password change revokes manual access tokens as well as extension sign-ins.
- The lockfile records the Node.js engine, so `npm install` does not rewrite it.

## What shipped in Slice 8

- A workspace default currency in Settings. New clients inherit it. Each client has its own currency and an optional hourly bill rate.
- An optional project bill rate, in the client's currency, and an optional member bill rate for that client. A project rate wins, then a member rate, then the client rate. History keeps every effective date. Past time keeps the rate that applied at 00:00 in the workspace timezone on that date. The default timezone is Asia/Colombo. Timesheet days use that same timezone.
- Billable amounts on timesheets and on the client and project tracked-time totals. Totals are grouped by currency. Owners and admins see them. Members do not, in the UI or on the server.
- A non-billable project is not billed, even when an entry is marked billable.
- See [docs/RATES.md](docs/RATES.md) for rounding, the error codes, and the migration defaults.

## What shipped in Slice 9

- An append-only log of every time entry add, edit, and delete, plus timer start and stop, from the web app, the Chrome extension, and the access-token API. The log row is written in the same transaction as the change. Deleting an entry keeps the log. The log stores no amounts.
- Time edits at `/reports/manual-time-edits`. The heading is **Time edits**. Owners and admins see everyone. Members see only their own entries. Filters cover the date range in the workspace timezone, member, client, project, and action. Each row shows the client. An edit by someone else is marked, for example “Edited by Jane for Sam”.
- Entries that already existed before the log have no history. The report says so. See [docs/TIME_CHANGES.md](docs/TIME_CHANGES.md).

## What shipped in Slice 10

- A Reports page at `/reports` with Time & Activity (time only), daily totals, weekly totals (Monday–Sunday in the workspace timezone), and work sessions. Time edits stays on that hub.
- Shared filters in the URL: date presets, member, client, project, to-do, and billable. Group by member, client, project, to-do, or date. A column chooser is remembered per report.
- CSV export of the same filters, grouping, and columns. Amounts stay in their own currency columns. Members see only their own rows and no amounts, in the page and in the CSV.
- See [docs/REPORTS.md](docs/REPORTS.md).

## What shipped in Slice 12

- Budgets on projects and clients, by hours or by cost in the client's currency. Total, weekly, or monthly, with an optional start date, in the workspace timezone. See [docs/BUDGETS.md](docs/BUDGETS.md).
- In-app alerts at a percent of the budget. An optional project hard stop blocks new timers and manual entries once the budget is already used up, for the web app, the Chrome extension, and the API.
- A Budgets report at `/reports/budgets`, with CSV and PDF export. Members see hours progress for projects they track, and no money.

## What shipped in Slice 15

- Record a full or partial payment on an open invoice: amount in the client's currency (a thousands comma is accepted, as in `1,000.00`), paid-on date, method, note, and who recorded it. The invoice keeps a payment history. Correct and delete update paid and amount due, and each change is written to the status history.
- The status stays open while a balance remains and becomes paid when the amount due is 0. Overdue appears when the due date has passed in Asia/Colombo and a balance remains. The invoice page, the public client page, and the PDF show paid, amount due, and overdue.
- An overpayment is refused. No credit balance is stored.
- Void and reopen stay blocked while any payment exists. A paid invoice cannot be voided or reopened until its payments are removed, which returns it to open.
- Client invoices and invoice aging reports, with CSV and PDF export and saved reports. Drafts and void invoices are excluded. Aging buckets are Current, 1-30, 31-60, 61-90, and 90+ days past the due date, totaled per currency. A past as-of date counts only payments on or before that date. Members do not see these reports.

## Client Onboarding

- **Client Onboarding** at `/onboarding`, under Admin, is for owners, admins, and managers. Members get a 403 on the page and on its save action.
- One form creates a client, or picks an active one, and registers 1 to 20 projects for it. Everything is saved in one transaction, so an invalid field saves nothing.
- The fields and validation are the ones on the create forms for clients and projects. It sets no rates or budgets; owners and admins add those on the edit pages.
- Managers can create a client here. The Clients create, edit, and archive pages are still limited to owners and admins.
- The sidebar label for `/projects` is **Project Registry**.

## Support Reporting

- The sidebar's **ULIX SUPPORT** group holds **Queue** (`/desk`, every role) and **Insights** (`/desk/reports`, owners, admins, and managers). Members get a 403 on the report and its CSV export.
- It reads Support Queue tickets only. Project to-dos and Planner cards are never counted.
- Targets: first response under 4 hours and resolution under 24 hours, measured in clock hours from creation.
- The first response is the first staff comment the customer can see. Internal notes do not count.
- Resolution is the move to Completed. Reopening clears it and adds one to the reopen count.
- Reopen rate is tickets reopened in the range over tickets resolved or reopened in it.
- Ticket Age and Pending Agent Reply show the open backlog now, whatever the date range. Days and weeks follow the workspace time zone.
- The migration fills first response from existing comments. There is no status history, so tickets completed before it use their last update as the resolved time, and earlier reopens are not counted.

## To-dos

- Each project has a To-dos tab: add, edit, assign, mark done, reopen, archive, and delete when the to-do has no time. The timer, manual entries, and entry edits can set one. Done and archived to-dos stay on old entries and leave the picker.
- A member sees to-dos they created or are assigned to. Owners and admins see every to-do. There is no manager role, and a project has no manager. A member can rename, describe, archive, and delete only to-dos they created. On someone else's to-do they can mark it done or reopen it, and log time against it. Assignees stay as an owner or admin set them.
- Time reports can group and filter by to-do. Work session CSV includes a To-do column. Members still see no money.

## Email notifications

Email uses the SMTP settings `INVOICE_SMTP_*` (see [docs/DEPLOY.md](docs/DEPLOY.md#email-smtp)). Owners and admins turn each flow on or off under **Settings → Email Notifications**, with no redeploy. All four start on. The card shows `Configured: <from address>` or `Not configured`, and **Send test email** sends one message to the signed-in person, at most once every 30 seconds.

| Flow | When on | When off |
| --- | --- | --- |
| Invoices & Quotations | **Send** emails the Client, with the PDF attached | **Send email** is disabled and the server refuses. A draft stays a draft |
| Customer Support Portal Invites | A new invite is emailed, and the copy link is still shown | Copy link only |
| Support Ticket & Customer Comment Updates | Customers get **Customer Comments**. The assignee, or `INVOICE_SMTP_FROM` when unassigned, gets new portal tickets and customer replies | Saved, not emailed |
| Team Member Invites & Password Resets | The set-password link is emailed, and the copy link is still shown | Copy link only |

- **Internal Notes are never emailed.** Project task comments are never emailed, whichever tab they are on.
- A mail problem never blocks the action. The invite, account, ticket, or comment is saved, and invite and team screens say to copy the link.
- Links in ticket emails come from `ULIXDESK_PUBLIC_ORIGIN`, and customer links prefer `PORTAL_PUBLIC_URL`. With neither set, ticket emails carry no link.

## Deferred

- Chrome Web Store publishing
- Screenshots, activity percentage, and idle tracking
- Approvals and reasons
- Saved reports and PDF export
- Pay rates
- Import, duplicate, and transfer
- Invoicing, auto-invoicing, invoice notes, tax, and net terms
- Client logins, public signup, and SSO
