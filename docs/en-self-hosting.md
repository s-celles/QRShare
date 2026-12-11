# Self-hosting and Embedding QRShare

QRShare is a static web app: the output of `bun run build` (`dist/`) can be served
from any web server, or bundled into another product (a desktop app, an intranet
portal) and served from there. Each release publishes a pinned, verifiable copy of
that directory for integrators. This page explains how to download and verify it,
how to serve it, which Content Security Policy it runs under, what the licences
require, and how to keep it isolated from the host application.

## Download

Every release `vX.Y.Z` on the
[releases page](https://github.com/s-celles/QRShare/releases) has three assets:

| Asset | Content |
|-------|---------|
| `qrshare-dist-X.Y.Z.zip` | The build, as a zip archive |
| `qrshare-dist-X.Y.Z.tar.gz` | The same files, as a gzip-compressed tar archive |
| `SHA256SUMS` | SHA-256 of both archives, in GNU `sha256sum` format |

Both archives hold the same files with the same bytes, under a single top-level
directory:

```
qrshare-X.Y.Z/
├── index.html              entry point (open it, or the directory URL ending in /)
├── LICENSE                 QRShare's licence (BSD-3-Clause)
├── THIRD-PARTY-NOTICES     licences of every bundled or copied third-party component
├── BUILD-INFO.json         version, full commit SHA, build date, Bun version
├── main.<hash>.js          application bundle
├── styles.<hash>.css       stylesheet
├── encode-worker.js        QR encoding worker
├── decode-worker.js        QR decoding worker
├── sw.js                   service worker
├── zbar.wasm               QR scanner (LGPL-2.1-or-later, replaceable)
├── manifest.webmanifest
├── assets/                 icons, shortcut icons, screenshots
└── cimbar/                 libcimbar runtime (MPL-2.0) and its two workers
```

The single-file `qrshare.html` package and source maps are not part of the
archives. The asset names, the top-level directory and the files at its root are a
public contract: renaming or removing them is announced in the changelog as a
breaking change.

The archives are reproducible: entries are sorted, every file has the commit time
of the tag as its modification time, owner and group 0, mode 0644 (0755 for
directories), and the gzip header holds no name or time. Rebuilding the tagged
commit with the same Bun version (pinned by `packageManager` in `package.json`) and
the committed `bun.lock` gives the same files.

## Verify

Download the archive and `SHA256SUMS` into one directory, then:

```bash
sha256sum -c SHA256SUMS --ignore-missing
```

`SHA256SUMS` is published next to the archives, so it detects a corrupted download,
not a compromised release. What protects you is **pinning the hash**: record the
SHA-256 of the archive in your own repository when you review an upgrade, and have
your build check it. `BUILD-INFO.json` names the exact commit, so you can compare
with the tag.

## Self-host

Serve the `qrshare-X.Y.Z/` directory as it is. Requirements:

- **MIME types.** `.wasm` as `application/wasm` (needed for streaming compilation),
  `.js` as `text/javascript`, `.css` as `text/css`, `.webmanifest` as
  `application/manifest+json`. With `X-Content-Type-Options: nosniff`, a wrong
  type stops the file from loading.
- **Sub-paths.** Every URL the app uses for its own files is relative, so it works
  from any directory (for example `https://example.org/vendor/qrshare/`). Open it as
  `…/index.html` or as a directory URL **ending in `/`**: without the slash, relative
  URLs resolve against the parent directory. The workers are created from URLs
  resolved against `document.baseURI`, so a `<base>` element is honoured for them.
  WebAssembly files are found next to the script that loads them: `zbar.wasm` next
  to the main script (`main.<hash>.js`, at the root of the directory), and the
  libcimbar `.wasm` next to its worker in `cimbar/`. Keep the layout as it is.
- **Routing.** Views live in the URL fragment (`#/scan`, `#/send/qr`…), so the
  server needs no rewrite rules.
- **Service worker.** On `http:` and `https:` pages QRShare registers `./sw.js`,
  whose scope is the directory it is served from; it precaches the app for offline
  use and uses one cache per build. On any other scheme (`file:`, a custom scheme of
  a desktop host), or without the Service Worker API, registration is skipped; if
  registration fails, QRShare keeps working without offline caching. To stop an
  embedded copy from installing a worker, serve `sw.js` with a 404, or unregister it
  from the host (`navigator.serviceWorker.getRegistrations()`).
- **Third-party notices.** `THIRD-PARTY-NOTICES` has no extension; static hosts
  usually serve it as `application/octet-stream`, so browsers download it. Serve it
  as `text/plain; charset=utf-8` if you link to it.

## Content Security Policy and headers

QRShare runs under this **strict offline policy**, with no `'unsafe-inline'` and no
`'unsafe-eval'`:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self';
style-src 'self'; img-src 'self' blob: data:; media-src blob:; object-src blob:;
frame-src blob:; connect-src 'self'
```

Send it on **every** response, including the scripts, the workers and `sw.js`: a
worker gets its policy from its own response. Notes on each source:

- `'wasm-unsafe-eval'` lets the zbar, wirehair and libcimbar WebAssembly modules
  compile. It does not allow JavaScript evaluation.
- `img-src blob: data:` is for generated QR codes and previews of received images;
  `media-src blob:` for received audio and video.
- `object-src blob:` and `frame-src blob:` are for the preview of received PDF
  files. Chromium loads the PDF viewer of an `<object>` as a frame, so it also
  checks `frame-src`. QRShare embeds only bytes that start with `%PDF-`, from a copy
  typed `application/pdf`. Leave both out if you do not need PDF previews: the
  preview then stays empty, and the file can still be downloaded.
- `connect-src 'self'` covers the app's own files. QRShare never fetches `blob:` or
  `data:` URLs, which `'self'` does not match.

Recommended extra headers and directives:

| Header or directive | Value | Why |
|---------------------|-------|-----|
| `base-uri` | `'none'` (or `'self'` if you inject a `<base>`) | No base-URL injection |
| `form-action` | `'none'` | QRShare submits no forms |
| `frame-ancestors` | your host's origin, or `'none'` | Control who can frame QRShare |
| `X-Content-Type-Options` | `nosniff` | No MIME sniffing of received or served files |
| `Referrer-Policy` | `no-referrer` | Nothing leaks through links |
| `Cross-Origin-Opener-Policy` | `same-origin` | Isolates the window from cross-origin openers (it also cuts the `window.opener` link used by the app handoff of [Apps Built on QRShare](en-apps.md); leave it out if you use the handoff) |
| `Permissions-Policy` | `camera=(self), microphone=(self), clipboard-read=(self)` | The scanner and receivers use the camera, audio transfers the microphone, and the scanner reads pasted screenshots from the clipboard; deny what you do not need |

QRShare's own code sets styles only through stylesheet classes and per-property
assignments, injects no `style` attribute, `<style>` element or inline event handler
into the HTML it renders, and uses no string evaluation. `bun test` checks this on
the sources and on the build, and the CSP smoke test (below) checks it in a real
browser.

### Checking a build under the policy

`bun run csp-smoke` serves a copy of `dist/` from `/sub/qrshare/` with the strict
policy on every response and opens it in headless Chrome or Chromium. An extra
probe script, added to the copy only, drives the shipped app: it opens every
top-level route (the network views only up to their start screen, without joining),
creates and sends a QR code (encode worker), scans with a fake camera (decode
worker) and starts both CIMBAR workers. For the file previews (text, PNG, PDF and
Markdown) the probe renders QRShare's `FilePreview` component compiled from the
sources into the probe itself, not the copy inside the shipped bundle, under the
same page and policy. The run fails on any policy violation, error or unhandled
promise rejection, with one accepted exception: the user guide (`#/guide`) tries to
load Mermaid from its CDN, which the policy blocks (`script-src-elem`), and its
diagrams then stay as source text. Without a browser it is
skipped, except in CI. The browser is taken from `CHROME_BIN` or `CHROME`, the
`PATH` (`google-chrome`, `chromium`…), or the Playwright browser cache.

## Network features

The strict policy is an **offline** profile: QRShare's air-gapped transports
(animated QR codes, CIMBAR, audio) and the scanner, creator and previews need nothing
else. The network features need additional `connect-src` sources:

| Feature | Needs |
|---------|-------|
| WebRTC transfers, nearby devices, collaborative editing, paste board | The signalling relays of the strategy chosen in Settings → WebRTC, or the relays the user configured there. Defaults (from Trystero): **Nostr** `wss://` relays such as `wss://nos.lol` and `wss://relay.damus.io` (`DEFAULT_RELAY_URLS.nostr` in `src/webrtc/strategies.ts`); **BitTorrent** trackers `wss://tracker.webtorrent.dev`, `wss://tracker.openwebtorrent.com`, `wss://tracker.btorrent.xyz`, `wss://tracker.files.fm:7073`; **MQTT** brokers `wss://test.mosquitto.org:8081`, `wss://broker.emqx.io:8084`, `wss://broker.hivemq.com:8884` (`getDefaultMqttRelayUrls()`). In practice `connect-src 'self' wss:` is the simplest choice. |
| OpenTimestamps proofs of pastes | `https://alice.btc.calendar.opentimestamps.org https://bob.btc.calendar.opentimestamps.org https://finney.calendar.eternitywall.com https://a.pool.opentimestamps.org https://b.pool.opentimestamps.org` (`ALLOWED_CALENDAR_HOSTS` in `src/paste/ots/calendar.ts`) |
| Checking a proof against Bitcoin | `https://blockstream.info https://mempool.space` |
| MQTT signalling strategy | Also `worker-src 'self' blob:`: mqtt.js runs its keep-alive timers in a worker created from a `blob:` URL (worker-timers) |
| Mermaid diagrams in the documentation pages | `script-src https://cdn.jsdelivr.net` and `style-src 'unsafe-inline'` (Mermaid writes inline styles). Not recommended: without them the diagrams are shown as source text |

STUN and TURN traffic (ICE) is not governed by `connect-src`; TURN servers are set
in Settings → WebRTC (see [Connectivity and TURN](en-connectivity-and-turn.md)).

## Licences and notices

QRShare is BSD-3-Clause. Keep `LICENSE` and `THIRD-PARTY-NOTICES` with every copy you
distribute, and make them reachable by your users, for example from your About box;
QRShare's own About window links to `THIRD-PARTY-NOTICES`. Two components carry
obligations beyond attribution:

- **libcimbar** (`cimbar/`, MPL-2.0). The files are unmodified upstream release
  artifacts of libcimbar v0.6.7c. The MPL applies per file: if you modify them, you
  must make the source of the modified files available under the MPL-2.0.
  `THIRD-PARTY-NOTICES` also lists the libraries statically linked into its
  WebAssembly runtime.
- **zbar.wasm** (`@undecaf/zbar-wasm`, LGPL-2.1-or-later). It is a separate file that
  users may replace with a compatible build. Keep it as a separate file (do not
  merge it into another bundle), and give users the corresponding-source URL listed
  in `THIRD-PARTY-NOTICES`, or the notice itself.

`THIRD-PARTY-NOTICES` is generated at build time from what the bundles actually
contain (see [Development](en-development.md#third-party-notices)).

## Origin isolation

Serve QRShare on an **origin of its own** (a separate host name, or a separate host
of your custom scheme), never on the origin of a page that holds privileged APIs —
a native bridge, tokens, cookies. Content received by QRShare comes from other
people's devices; isolating its origin keeps a mistake in QRShare, or in a library
it uses, away from your application's privileges.

When you embed it in an iframe:

```html
<iframe src="https://qrshare.example.org/index.html"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-popups"
        allow="camera; microphone; clipboard-read; clipboard-write"></iframe>
```

- `allow-scripts allow-same-origin` are needed for workers, storage (settings,
  identity and contacts in `localStorage`, collaborative documents in IndexedDB) and
  the service worker. Combining them is only safe
  because the frame has a **different origin** from the host page; on the same
  origin, the frame could remove its own sandbox.
- `allow-downloads` lets users save received files; `allow-popups` opens external
  links and the app handoff windows.
- Grant only the `allow` features you need: `camera` for the scanner and receivers,
  `microphone` for audio transfers, `clipboard-read` for scanning a pasted screenshot,
  `clipboard-write` for the copy buttons.
- Do not expose host APIs to the frame through `postMessage` without checking
  `event.origin`. QRShare's own app handoff checks origins on both sides.

## Outside the strict offline profile

- `qrshare.html`, the single-file package (`bun run package`), inlines its main
  script and styles, so it needs `'unsafe-inline'`. It is not part of the release
  archives; use the directory build instead.
- The network features above need the extra `connect-src` sources listed for them.
- Mermaid diagrams in the documentation pages are loaded from a CDN.
