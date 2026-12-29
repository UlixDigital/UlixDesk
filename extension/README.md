# UlixDesk Chrome extension

The extension is Manifest V3. It is not in the Chrome Web Store. Load the unpacked build, then sign in from the popup.

## Install

From the repository root:

```bash
npm run build:extension
```

That writes `extension/dist`, `extension/ulixdesk-extension.zip`, and `extension/extension-build.json`. None of them is committed. The zip includes `INSTALL.txt`. Staff can also download that zip from Settings after signing in. The steps are the same either way, and they are written up at `/help/extension`.

The manifest `version` in `extension/dist` is stamped at build time: the release version plus a build number, for example `0.2.0.42`. `version_name` includes the short commit SHA. The popup footer and the options page show the installed version. Unpacked copies do not auto-update. To update, download the new zip, replace the folder, and click Reload on `chrome://extensions`.

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Choose **Load unpacked** and select the `extension/dist` folder.

The unpacked id is `cjlaoflbipaehclleojofopapalhiooe`. The server must list that id in `ULIXDESK_EXTENSION_IDS`. Local `.env` already does.

## Release a new version

From the repository root, run one command and commit the two files it changes:

```bash
node extension/bump-version.mjs patch
```

Use `patch`, `minor`, `major`, or an exact version such as `1.0.0`. It writes `extension/manifest.json` and `extension/release.json` (`latestVersion` and `releasedAt`) together. The build and the tests fail if the two versions differ.

`releasedAt` starts the 3-day update window and defaults to now. If the release ships later, pass that time: `--released-at 2027-01-05T09:00:00Z`. The server reads `release.json` when it is built, so a release takes effect on deploy.

## Stop and save

**Stop** saves the time at once and shows it with a notes box. **Save and exit** adds the note to that entry, and then the Start form comes back. Notes are kept in `chrome.storage.local` while you type, so closing the popup does not lose them. If UlixDesk cannot be reached, the popup says so and keeps both the timer and the text.

## Updates

The popup asks the server for the latest release when it opens, and the background asks every 30 minutes. The answer is kept in `chrome.storage.local`, so the popup shows it straight away and the window still runs out while the server is unreachable.

- For 3 days after `releasedAt`, an older extension shows an amber **Update available** banner with **Download update**. Time tracking keeps working.
- After that it shows **Update required** with **Download latest version**, and cannot start a timer. A timer that is already running keeps running and can still be stopped and saved.

The download link opens the server's `/api/extension/download`, which needs a website sign-in.

## Sign in

1. Click the UlixDesk toolbar button.
2. A zip from Settings already points at the server that served it. A local unpacked build leaves the server blank. **Use production** selects `https://desk.ulixdigital.com`. **Use staging** selects the rehearsal site. **Custom server** is any other origin.
3. Enter the UlixDesk email and password and choose **Sign in**.
4. When Chrome asks, allow the extension to reach that server. It asks only for that origin.
5. The popup shows the name and email. **Sign out** revokes the sign-in on the server.

The password is not saved. This browser keeps the server URL, a 15-minute access token, a refresh token, and the name and email in `chrome.storage.local`.

## Point it at a local server

1. In another terminal, from the repository root: `npm run db:up`, then `npx prisma migrate deploy`, then `npm run user:bootstrap`, then `npm run dev`.
2. Open the extension popup.
3. Choose **Custom server**.
4. Enter `http://127.0.0.1:3000` (no path).
5. Sign in with the bootstrap email and password from `.env` (`owner@ulix.local` / `local-owner-password` unless you changed them).
6. Allow Chrome to reach `http://127.0.0.1:3000`.

`npm run dev` listens on `127.0.0.1` only. Use that host, not a LAN address, unless the app is actually listening there.

To rehearse against staging instead, choose **Use staging**. That origin is `https://staging.desk.ulixdigital.com`.

## Access token fallback

If a timer is running and this Chrome profile closes, heartbeats stop. UlixDesk stops that timer 10 minutes after the last heartbeat. Opening the profile again before those 10 minutes sends a heartbeat and the timer keeps running. Stopping it yourself still stops it at that moment. A timer started on the website is left running unless this extension has been heartbeating it.

Extension access, on the website, can still create an access token. Open the extension options (right-click the toolbar button, then Options), paste the server URL and the token, then choose Save, Grant permission, and Test connection. That replaces a popup sign-in on this browser. Changing the password revokes that token. Create a new one if you still need it.
