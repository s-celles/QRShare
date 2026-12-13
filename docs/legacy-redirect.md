# Legacy address redirect

QRShare moved to the GitHub organisation QRSharix and is served at the root of
**https://qrsharix.github.io/** (source:
[QRSharix/qrsharix.github.io](https://github.com/QRSharix/qrsharix.github.io)).
This repository, `s-celles/QRShare`, no longer contains the app: its `main` branch
deploys a small static **redirect site** to the former address
**https://s-celles.github.io/QRShare/**, so that links, bookmarks, documentation links
and app handoffs keep working, and installed copies are told what to do.

The app's full source stays in the git history and in every tag (`v*`, `collab-v*`,
`collab-dist-v*`) and the `collab-dist` branch, so dependencies such as
`github:s-celles/QRShare#collab-dist-vX.Y.Z` still resolve.

## Architecture

```
old link / tab / install ──► https://s-celles.github.io/QRShare/<path>?<q>#<frag>
        │                     (GitHub Pages: index.html, or 404.html for a missing <path>)
        │
        │  old service worker still registered? ── yes ─► old sw.js, network-first:
        │                                    returns the NEW redirect page (online);
        │                                    the browser then updates /QRShare/sw.js
        │                                    → final sw.js: skipWaiting; on activate:
        │                                      delete qrshare-* caches, claim, unregister
        ▼
redirect page (index.html / 404.html) + redirect.js + redirect.css + manifest
        ├─ installed app? ── no ─► location.replace(<new origin><mapped path>?<q>#<frag>)
        └─ yes ─► notice (en / fr / ar), link to the same target, [Save my contacts]
```

| File | Role |
|---|---|
| `index.html` | Page template, rendered by `scripts/build.ts` as `dist/index.html` (relative URLs) and `dist/404.html` (`/QRShare/…` URLs, since GitHub Pages serves it at any depth) |
| `src/redirect/target.ts` | `redirectTarget()`, `newPathFor()`: the target URL (pure) |
| `src/redirect/display.ts` | `isInstalledApp()`: browser tab or installed app (pure) |
| `src/redirect/messages.ts` | Notice texts in English, French and Arabic; `pickLocale()` (pure) |
| `src/redirect/export.ts` | `contactsExportJson()`: Save my contacts (pure) |
| `src/redirect/page.ts` | `runRedirectPage()`: redirect, or render the notice (browser globals injected, tested with stubs) |
| `src/redirect/main.ts` | Entry (`redirect.js`): runs `runRedirectPage()` with the real globals |
| `src/redirect/retire.ts`, `src/redirect/sw.ts` | Final service worker (`sw.js`) |
| `src/redirect/redirect.css` | Styles of the page and the notice (light and dark) |
| `manifest.webmanifest`, `assets/icon*` | Legacy manifest and the five icons of the old app, unchanged bytes |
| `scripts/build.ts` | `bun run build`: builds `dist/` (or `--outdir <dir>`, `QRSHARE_DIST`) |
| `scripts/serve-legacy.ts` | `bun run serve --root <dir> [--port 8080]`: local stand-in for GitHub Pages |

`bun test` covers the pure modules, the final worker with mocks, the build output, the
local server and the requirements table below; `bun run typecheck` checks everything.
CI (`.github/workflows/ci.yml`) runs both, builds, and deploys `dist/` to GitHub Pages
on every push to `main`. There is no release workflow any more: no version is released
from this repository.

## Redirect

In a browser tab, `redirect.js` calls `location.replace(target)` at once, so the old
address does not stay in the session history (Back does not return to it). The target is
`https://qrsharix.github.io` + the mapped path + `location.search` + `location.hash`,
the query and the fragment unchanged byte for byte (they are already percent-encoded
in `location`). For example:

| Old address | New address |
|---|---|
| `/QRShare/` , `/QRShare/index.html` | `/` |
| `/QRShare/#/send?policy=prefer-airgap&enc=deflate-b64u&name=note.md&…` | `/#/send?policy=prefer-airgap&enc=deflate-b64u&name=note.md&…` |
| `/QRShare/#/docs?page=user-guide&lang=fr` | `/#/docs?page=user-guide&lang=fr` |
| `/QRShare/does/not/exist?x=1#/scan` | `/?x=1#/scan` |
| `/QRShare/LICENSE` | `/LICENSE` |
| `/QRShare/THIRD-PARTY-NOTICES` | `/THIRD-PARTY-NOTICES` |

**Path map.** The app has always been a single page with hash routes, so the only old
paths with a counterpart of their own are `LICENSE` and `THIRD-PARTY-NOTICES` (linked
from the About window), plus `manifest.webmanifest`. The lookup is an exact match on
the raw path in a fixed table; every other path goes to `/`. `LICENSE` is deliberately
**not** deployed here, so `/QRShare/LICENSE` reaches `404.html` and redirects to the new
`/LICENSE`. `manifest.webmanifest` is deployed (see below), so its entry is only a
safeguard.

**No open redirect.** The old path is never concatenated into the target, which rules
out `//host` and `\host` tricks by construction. The query and the fragment are set
with the `URL` `search` and `hash` setters, which cannot change the scheme, host or
port; as a last check, any result whose origin is not `https://qrsharix.github.io`
falls back to `https://qrsharix.github.io/`. The tests run a corpus of crafted
addresses (`#@evil.example`, `#//evil.example`, `?//evil.example`, `#\\evil.example`,
`#javascript:…`, line breaks and tabs in the fragment, `/QRShare//evil.example`,
`/QRShare/%2F%2Fevil.example`, `/QRShare/../../x`, …).

**Without JavaScript**, a `<meta http-equiv="refresh">` inside `<noscript>` sends the
browser to `https://qrsharix.github.io/` (the query and the fragment are lost), and the
page always shows a link to the new address.

**Page hardening.** The pages have no inline script, style or event handler, and carry
the policy `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self';
manifest-src 'self'; base-uri 'none'; form-action 'none'`, plus
`<link rel="canonical" href="https://qrsharix.github.io/">`. The script sends the query
and the fragment nowhere but to the target, logs nothing, and registers no service worker.

## Notice in an installed copy

A cross-origin navigation inside an installed app's window leaves its scope: the browser
shows the new site in an in-app browser frame, and the user is never told to reinstall.
So when the page runs in an installed app — `display-mode` `standalone`,
`window-controls-overlay`, `minimal-ui` or `tabbed`, or `navigator.standalone` on iOS;
not `fullscreen`, which a browser tab in F11 full screen also matches — it shows a
notice instead of redirecting. The notice:

- says that QRShare moved to https://qrsharix.github.io/ and that this copy no longer
  works or updates; asks the user to install QRShare from the new address, then to
  uninstall this copy;
- links to the same target as the redirect (so a shortcut route such as `#/send/qr` is
  kept), opened in the browser (`target="_blank" rel="noopener"`), where the new app can
  be installed;
- says which data stays behind (next section), and that the device identity cannot be
  moved, so contacts must add the new identity again;
- warns **not to choose "clear data"** when uninstalling: the origin
  `https://s-celles.github.io` is shared with Progressive Web Office and CAScad, and
  clearing it erases their data too;
- when trusted contacts are stored, offers **Save my contacts**: it downloads
  `qrshare-contacts.json`, byte for byte what the app's own **Export** produces
  (`{ "version": 1, "qrshare_contacts": [...] }`), which the new app imports through
  **Manage Contacts → Import**.

The notice is in English, French or Arabic: the language stored by the old app
(`localStorage["qrshare-locale"]`), otherwise the first supported language of the
browser, otherwise English; `<html>` gets `lang`, and `dir="rtl"` for Arabic. It is built
with `textContent` only.

"Save my settings" (`qrshare-config.toml`) was left out: it would need a copy of the
app's TOML serializer and settings defaults, and the few settings (theme, language,
relays, TURN servers) are quick to set again (REQ-MOV-017, W).

## What stays in the old origin

Storage belongs to the **origin** `https://s-celles.github.io`, not to `/QRShare/`. None
of it is moved to the new origin:

| Store | Key / name | Content | Carried over |
|---|---|---|---|
| localStorage | `qrshare_identity` | Device identity (ECDSA and ECDH key pairs) | No: the new app creates a new identity |
| localStorage | `qrshare_trusted_contacts` | Trusted contacts | **Save my contacts**, then Import |
| localStorage | `qrshare_device_name`, `qrshare_discovery_mode` | Discovery name and mode | No |
| localStorage | `qrshare-theme`, `qrshare-locale`, `qrshare-webrtc-settings` | Theme, language, relays, TURN servers | No (set again) |
| localStorage | `qrshare.collab.identity` | Collaborative-editing name and colour | No |
| IndexedDB | `qrshare-collab-doc-<room>`, `qrshare-collab-log-<room>` | Collaborative documents and version log | No: they re-sync when rejoining a room that peers still hold |
| Cache Storage | `qrshare-<build>`, `qrshare-share-target` | App shell, pending shared file | Deleted by the final service worker |
| sessionStorage | `qrshare-handoff-return`, `qrshare-handoff-reply` | Per tab, transient | n/a |

## Final service worker

The old app registered `./sw.js` from `/QRShare/` (script `/QRShare/sw.js`, scope
`/QRShare/`, classic script, default `updateViaCache`, so update checks bypass the HTTP
cache). The redirect site serves a new `/QRShare/sw.js` whose bytes differ, so the
browser installs it at its next update check. It has `install` and `activate` listeners
only (no `fetch`, `message`, `push` or `sync`), caches nothing, and:

1. on `install`, calls `skipWaiting()`;
2. on `activate`, deletes the caches whose name starts with `qrshare-` — and only those:
   the caches of the other apps of the shared origin are kept (the old worker deleted
   every cache but its own, a bug corrected here);
3. calls `clients.claim()`, then `registration.unregister()`.

Each step is isolated: a failure is logged and the next step still runs; the activation
promise never rejects.

**No forced reload.** The worker does not navigate, reload or message any page. A tab or
window still running the old app keeps running (a transfer in progress is not
interrupted). The old app's own update banner ("A new version of QRShare is available",
**Reload**) appears there, because a new worker was activated for a page an older one
served; the reload, or any later navigation, loads the redirect page from the network.

### Transition timeline and limits

GitHub Pages sends `Cache-Control: max-age=600`, so the redirect may take up to ten
minutes to reach a browser that just loaded the old pages.

| Case | What happens |
|---|---|
| Fresh visit, no old worker | The redirect page from the network redirects at once. |
| Old worker registered, online | The old worker is network-first for pages, so it returns the **new** redirect page (or `404.html` for a deep path), which redirects or shows the notice at once. After that navigation the browser checks `/QRShare/sw.js`, installs the final worker, and the registration is gone within seconds. |
| Old worker registered, offline | The old worker serves the cached old app until the device is online again. |
| Old-app tab left open | When it becomes visible again, the old app asks for an update; the final worker retires the registration and the update banner appears. The tab is not reloaded. Until it is, parts of the old app that load files on demand (workers, WebAssembly, the CIMBAR runtime) may fail, since those files are no longer deployed and their cache is deleted. |
| Fragment kept | A reload from the banner (or any navigation) keeps the address, so the redirect keeps the route. The old app already removes handoff payloads from the address once read. |
| Installed app, `share_target` | Before the update, the old worker still answers the POST and redirects to `#/send?shared=1`, where the notice is shown: **the shared file is not forwarded** (it cannot cross origins, and its cache is deleted). After the update a POST to `/QRShare/` gets **405** from GitHub Pages. The legacy manifest has no `share_target`, so the share entry disappears once the browser updates the installed app's manifest (Chrome checks it when the app is launched, at most about once a day; Android WebAPKs can take longer). |
| Handoff with `window.opener` | `location.replace` keeps the opener, but messages now come from `https://qrsharix.github.io`: an integration that checks `event.origin === "https://s-celles.github.io"` rejects them until it accepts the new origin. |
| Integration reading the old manifest | It still finds `qrshare_handoff` (GitHub Pages sends `Access-Control-Allow-Origin: *`), uses the fragment handoff, and the redirect forwards it. |
| Link captured by the old installed app | The user sees the notice instead of the handoff; the notice's link keeps the route, but the opener is lost. |
| No JavaScript | Meta refresh to the root; the query and the fragment are lost. |

## Legacy manifest

`manifest.webmanifest` keeps the install identity and appearance of the old one — `id`
`/QRShare/`, `start_url` and `scope` `./`, `display` `standalone`, name, colours and the
same five icon files with the same bytes — so browsers update installed copies silently,
without the name or icon change confirmation, and the old icon keeps launching (and shows
the notice). It drops `share_target`, `shortcuts`, `screenshots`, `launch_handler` and
`display_override`. It keeps `qrshare_handoff` unchanged, so integrations that
feature-detect through the old manifest keep using the fragment handoff.

## Local verification

```sh
# 1. The old app, built from the last app commit of this repository
git worktree add /tmp/qrshare-old c231a20
(cd /tmp/qrshare-old && bun install && bun run build)
bun run serve --root /tmp/qrshare-old/dist --port 8080
#    In Chromium: open http://localhost:8080/QRShare/, install the app, add a contact,
#    change the language, open a second tab on #/send/qr.
# 2. Stop the server, then serve the redirect site on the same port and path
bun run build
bun run serve --root dist --port 8080
```

`serve-legacy` serves the directory at `/QRShare/`, `404.html` with status 404 for a
missing path, 405 for POST, and `Cache-Control: no-cache` (so the swap takes effect at
once). `localhost` is a secure context, so service workers and installation work there.
The redirect target stays the real `https://qrsharix.github.io/`.

## Manual verification record

### 2026-12-13 — local, headless Chromium (Playwright build 1255)

Redirect site built by `bun run build`, served by `serve-legacy` at
`http://localhost:<port>/QRShare/`; requests to `https://qrsharix.github.io/` were
answered by a stub to record the final address. Installed display modes were emulated
by overriding `matchMedia` for `display-mode` queries (Chromium's media emulation does
not cover `display-mode`) and by setting `navigator.standalone`.

Browser tab:

- [x] `/QRShare/` → `https://qrsharix.github.io/`
- [x] `/QRShare/#/send?policy=prefer-airgap&enc=deflate-b64u&name=note.md&type=text%2Fmarkdown&data=U1bwyy9J5eLySM3JyddRKM8vyklR5AIA` → same fragment on the new origin, byte for byte
- [x] `/QRShare/#/docs?page=user-guide&lang=fr` → `https://qrsharix.github.io/#/docs?page=user-guide&lang=fr`
- [x] `/QRShare/does/not/exist?x=1#/scan` (status 404) → `https://qrsharix.github.io/?x=1#/scan`
- [x] `/QRShare/LICENSE` → `/LICENSE`; `/QRShare/THIRD-PARTY-NOTICES` → `/THIRD-PARTY-NOTICES`
- [x] `?a=b+c%2B` kept as is
- [x] crafted `#//evil.example`, `#@evil.example`, `?//evil.example`, `#javascript:alert(1)`, `/QRShare//evil.example`, `/QRShare/%2F%2Fevil.example` all stay on `https://qrsharix.github.io`
- [x] Back after the redirect returns to the page before the old address, not to it
- [x] JavaScript disabled: the meta refresh goes to `https://qrsharix.github.io/`
- [x] no request other than the page, `redirect.js`, `redirect.css` and the icon before the navigation to the target; no console message (no CSP violation) apart from the expected 404 status of `404.html`

Installed copy (notice):

- [x] `standalone`, `minimal-ui`, `window-controls-overlay` and `navigator.standalone`: notice shown, no navigation; `fullscreen` alone redirects
- [x] language: stored `fr` → French, stored `ar` → Arabic with `dir="rtl"`, `auto` with browser `fr-CA` → French, otherwise English
- [x] the link keeps the route (`#/send/qr`; on a deep 404 path `?x=1#/scan`), opens with `target="_blank" rel="noopener"`
- [x] **Save my contacts** shown only when contacts are stored; it downloads `qrshare-contacts.json`, equal to the app's export format; no CSP violation

Old-install transition (old app built from `c231a20`, then the redirect site swapped in on
the same origin and path):

- [x] before the swap, offline: the old app still starts from its cache
- [x] old-app tab becoming visible again → update check → final worker installed; the `/QRShare/` registration is gone within about 1–2 s
- [x] Cache Storage: `qrshare-<build>` deleted; planted `pwo-test` and `cascad-test` caches kept
- [x] localStorage `qrshare-*` and `qrshare_*` keys kept
- [x] **no forced reload**: the open old-app tabs (`/QRShare/` and `#/send/qr`) keep running, same address and page state; both show the old app's update banner
- [x] **Reload** in the banner → redirect page from the network → `https://qrsharix.github.io/#/send/qr` (fragment kept)
- [x] installed-app launch while the old worker is still registered (no old tab open): the old worker serves the new page, the notice is shown in the stored language (Arabic, RTL) with Save my contacts, then the navigation's update check retires the worker and deletes the `qrshare-*` caches; later visits redirect and nothing is registered again
- [x] a saved `qrshare-contacts.json` is accepted by the new app's importer
  (`importContactsFromJson` of QRSharix/qrsharix.github.io at `ae3bc49`, run under Bun)

Not yet checked (needs real devices or the live site): Android share target before and
after the update, the removal of the share entry and shortcuts after the manifest update,
Firefox and Safari (macOS "Add to Dock", iOS Home Screen), the new app's screens behind
the forwarded routes (transfer chooser with `note.md`, French guide) and its Contacts →
Import in a browser, and `curl -sI -X POST https://s-celles.github.io/QRShare/` (expected
405) and the CORS header of the old manifest before deploying.

## Requirements (MOV)

Notation as in the app's `docs/requirements.md`: [EARS](https://alistairmavin.com/ears/),
MoSCoW priorities, and **Since** = `—` until deployed. A test checks that every ID cited
in code and tests is defined here, once, in an EARS pattern.


| ID | Pri | Since | Requirement |
|----|-----|-------|-------------|
| REQ-MOV-001 | M | — | When a page of the legacy site loads in a browser tab, the redirect script shall replace the location (`location.replace`, so the old address does not stay in the session history) with `https://qrsharix.github.io` plus the mapped path (REQ-MOV-003), with `location.search` and `location.hash` unchanged. |
| REQ-MOV-002 | M | — | The legacy site shall serve the same redirect page as `index.html` and as `404.html`, so that any missing path under `/QRShare/` also redirects. |
| REQ-MOV-003 | M | — | The redirect script shall map the old path through a fixed allow-list (`/QRShare/` and `/QRShare/index.html` → `/`, `/QRShare/LICENSE` → `/LICENSE`, `/QRShare/THIRD-PARTY-NOTICES` → `/THIRD-PARTY-NOTICES`, `/QRShare/manifest.webmanifest` → `/manifest.webmanifest`), send every other path to `/`, and never copy any part of the old path into the target. |
| REQ-MOV-004 | M | — | The redirect script shall always target the origin `https://qrsharix.github.io`, whatever the path, query and fragment of the old address, and fall back to `https://qrsharix.github.io/` if a computed URL has any other origin. |
| REQ-MOV-005 | M | — | If scripts are disabled, then the redirect page shall send the browser to `https://qrsharix.github.io/` with a `<meta http-equiv="refresh">` inside `<noscript>`, and the page shall always show a visible link to the new address. |
| REQ-MOV-006 | M | — | The redirect page shall contain no inline script, `<style>` element, `style=` attribute or inline event handler, and shall carry a Content Security Policy that allows only the site's own script, stylesheet, icons and manifest. |
| REQ-MOV-007 | S | — | The redirect page shall declare `<link rel="canonical" href="https://qrsharix.github.io/">`. |
| REQ-MOV-008 | M | — | The redirect page shall not send the query or the fragment anywhere but to the redirect target, and shall not log them. |
| REQ-MOV-010 | M | — | While the page runs in an installed app (`display-mode` `standalone`, `window-controls-overlay`, `minimal-ui` or `tabbed`, or `navigator.standalone` on iOS; not `fullscreen`), the redirect script shall show the notice and shall not navigate. |
| REQ-MOV-011 | M | — | The notice shall state that QRShare has moved to `https://qrsharix.github.io/`, that this installed copy no longer works or updates, and ask the user to install QRShare from the new address and then uninstall this copy. |
| REQ-MOV-012 | M | — | The notice shall offer a link to the target computed by REQ-MOV-001, opened in the browser (`target="_blank" rel="noopener"`). |
| REQ-MOV-013 | M | — | The notice shall be shown in English, French or Arabic: the language stored by the old app (`qrshare-locale`), otherwise the first supported primary subtag of `navigator.languages`, otherwise English, with `lang` and, for Arabic, `dir="rtl"` set on `<html>`. |
| REQ-MOV-014 | M | — | The notice shall say that the data of the old copy (settings, trusted contacts, device identity, device name, saved collaborative documents) stays on this device under the old address and is not moved, and that the device identity cannot be moved. |
| REQ-MOV-015 | M | — | The notice shall warn the user not to choose "clear data" when uninstalling the old copy, because it clears the whole `s-celles.github.io` origin, including Progressive Web Office and CAScad. |
| REQ-MOV-016 | S | — | Where the old copy holds trusted contacts, the notice shall offer **Save my contacts**, which downloads `qrshare-contacts.json` in the exact format of the app's contacts export (`{ "version": 1, "qrshare_contacts": [...] }`, two-space indent). |
| REQ-MOV-017 | W | — | The notice shall not offer a **Save my settings** download (dropped: it would need a copy of the app's TOML serializer and settings defaults, and the few settings are quick to set again). |
| REQ-MOV-020 | M | — | The legacy site shall serve a final classic-script service worker at `/QRShare/sw.js`, which calls `skipWaiting()` when it installs and caches nothing. |
| REQ-MOV-021 | M | — | When the final service worker activates, the final service worker shall delete only the caches whose name starts with `qrshare-` and keep every other cache of the shared origin. |
| REQ-MOV-022 | M | — | When the final service worker activates, the final service worker shall call `clients.claim()` and then `registration.unregister()`. |
| REQ-MOV-023 | M | — | The final service worker shall not navigate, reload or message any client; pages of the old app are left to the old app's update banner, and their next navigation reaches the redirect. |
| REQ-MOV-024 | M | — | The final service worker shall register no `fetch`, `message`, `push` or `sync` handler. |
| REQ-MOV-025 | M | — | If any step of the activation fails or is unsupported, then the final service worker shall go on with the remaining steps and shall not reject the activation's `waitUntil` promise. |
| REQ-MOV-026 | M | — | The redirect page shall not register any service worker. |
| REQ-MOV-030 | M | — | The legacy manifest shall keep the install identity and appearance of the old one: `id` `/QRShare/`, `start_url` and `scope` `./`, `display` `standalone`, `name` and `short_name` `QRShare`, the old theme and background colours, and the same five icon files at the same paths with the same bytes. |
| REQ-MOV-031 | M | — | The legacy manifest shall not declare `share_target`, `shortcuts`, `screenshots`, `launch_handler` or `display_override`. |
| REQ-MOV-032 | S | — | The legacy manifest shall keep `qrshare_handoff` unchanged, so that integrations reading it keep using the fragment handoff, which the redirect forwards. |
| REQ-MOV-033 | M | — | The redirect page shall link the legacy manifest (`<link rel="manifest">`). |
| REQ-MOV-040 | M | — | When a commit reaches `main` of `s-celles/QRShare`, the CI workflow shall install with `bun install --frozen-lockfile`, run `bun run typecheck` and `bun test`, build the redirect site with `bun run build` and deploy `dist/` to GitHub Pages. |
| REQ-MOV-041 | M | — | The legacy repository shall contain no release or collaboration-package workflow, and shall keep every existing tag and the `collab-dist` branch. |
| REQ-MOV-042 | M | — | The legacy README shall start with a "QRShare has moved" banner linking to `https://qrsharix.github.io/` and `https://github.com/QRSharix/qrsharix.github.io`. |
| REQ-MOV-043 | M | — | The legacy main branch shall contain only the redirect site, its build and tests, the README, `LICENSE`, `SECURITY.md`, `CHANGELOG.md` and this page, the full app source staying in the git history and tags. |
| REQ-MOV-044 | M | — | The legacy repository shall not be archived as part of this change. |
| REQ-MOV-050 | M | — | The legacy documentation shall describe the redirect, the notice, the final service worker, the known limits, the manual verification record and these requirements. |
| REQ-MOV-051 | M | — | The legacy changelog shall record the move under `[Unreleased]` and state that no further version is released from this repository. |
