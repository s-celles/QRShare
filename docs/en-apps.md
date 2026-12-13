# Apps Built on QRShare

Other web applications use QRShare to move their files between devices — with
animated QR codes when there is no network, or a direct connection when there is
one — instead of building their own transfer. They open QRShare's public pages
and talk to it inside the browser: nothing goes through a server.

| App | What it is | Sends with QRShare | Receives with QRShare | Status |
|-----|------------|--------------------|-----------------------|--------|
| [Progressive Web Office](#progressive-web-office) | Office suite in the browser | Documents | Documents | In use |
| [CAScad](#cascad) | Computer algebra notebook | Notebooks | Notebooks | In use |

## Progressive Web Office

[Progressive Web Office](https://github.com/s-celles/progressive-web-office)
([open the app](https://s-celles.github.io/progressive-web-office/)) opens, edits
and saves documents, spreadsheets and presentations entirely in the browser, in
OpenDocument and Microsoft Office formats, with real-time collaboration.

It relies on QRShare to:

- **Send a document** — *Send to another device…* hands the open document to
  QRShare. Small Markdown, CSV and LaTeX files (up to 16 KB) travel in the
  address (`#/send?data=…`); larger ones go through the
  [app handoff protocol](en-user-guide.md#exchanging-files-with-other-web-apps)
  (`postMessage`, up to 200 MB). The user chooses the transfer policy (air-gapped
  only, prefer air-gapped, any mode), and QRShare shows the animated QR codes.
- **Receive a document** — *Receive from another device…* opens QRShare's
  receive screen with a `return` address; once the file is received, QRShare's
  **Open in …** button brings it back into Progressive Web Office.
- **Sync a document without any network** — collaborators exchange the changes
  of a shared text document as signed frames shown and scanned as QR codes
  ([offline sync protocol](collab-sync-protocol.md)), with the collaboration
  engine of QRShare, `@scelles/collab`.

Both apps share the same visual style, and Progressive Web Office reads QRShare's
manifest to check which handoff protocol versions it supports. Its address of
QRShare can point to a self-hosted copy.

## CAScad

[CAScad](https://github.com/s-celles/CAScad)
([open the app](https://s-celles.github.io/CAScad/)) is an interactive computer
algebra notebook in the browser (Giac/Xcas and CortexJS kernels, reactive cells,
plots).

It relies on QRShare to:

- **Send a notebook** — *Send to device* hands `notebook.cascad.json` to QRShare
  with the [app handoff protocol](en-user-guide.md#exchanging-files-with-other-web-apps),
  after checking QRShare's manifest, with the same transfer policies as
  Progressive Web Office (air-gapped only, prefer air-gapped, any mode). With an
  older QRShare, the notebook is downloaded and QRShare opens its *Prepare a
  transfer* screen.
- **Receive a notebook** — *Receive* opens QRShare's receive screen with a
  `return` address; **Open in …** opens the received notebook in CAScad, which
  accepts only files coming from the configured QRShare address.

The address of QRShare can point to a self-hosted copy. CAScad's own
[sharing guide](https://s-celles.github.io/CAScad/#/docs?page=sharing) describes
these features from its side.

CAScad also shares QRShare's visual style.

## Building on QRShare

Any web application can do the same, with no library to install:

1. **Check support** — fetch QRShare's `manifest.webmanifest` and read
   `qrshare_handoff.versions` (and `features` for version 2).
2. **Send a file** — open `#/send?handoff=1&policy=…` (optionally `&mode=…`) and
   answer QRShare's `ready` message with the file; small text can travel in the
   address instead (`#/send?data=…`). An application with no `window.opener`
   (for example a desktop app that opens the system browser) can put a **text
   file** of up to 1 MiB in the address when the manifest lists the
   `send-file-fragment` feature: `#/send?enc=deflate-b64u&name=…&type=…&data=…`
   (see the snippet below).
3. **Receive a file** — open a receive screen such as `#/receive/qr` with
   `return=<your app's address>` (optionally `&reply=opener`), then wait for the
   `file` message from QRShare's origin.

A text file through the address, with a fallback to plain text for older
versions of QRShare:

```js
const QRSHARE = "https://s-celles.github.io/QRShare/";
const MAX_BYTES = 1_048_576;

async function supportsFileFragment() {
  try {
    const res = await fetch(new URL("manifest.webmanifest", QRSHARE));
    const manifest = await res.json();
    return manifest.qrshare_handoff?.features?.includes("send-file-fragment") === true;
  } catch {
    return false;
  }
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === "function") {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const { deflateSync } = await import("fflate"); // raw DEFLATE, same format
  return deflateSync(bytes, { level: 9 });
}

function toBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Address that opens QRShare's transfer chooser with a Markdown note. */
export async function qrshareSendUrl(markdown, name = "note.md", policy = "prefer-airgap") {
  const bytes = new TextEncoder().encode(markdown);
  if (bytes.length > MAX_BYTES) throw new Error("Too large for an address handoff");
  const params = new URLSearchParams({ policy });
  if (await supportsFileFragment()) {
    params.set("enc", "deflate-b64u");
    params.set("name", name);
    params.set("type", "text/markdown; charset=utf-8");
    params.set("data", toBase64Url(await deflateRaw(bytes)));
  } else {
    params.set("data", markdown); // older QRShare: arrives as text (message.txt)
  }
  return `${QRSHARE}#/send?${params}`;
}

// In a Tauri 2 app: import { openUrl } from "@tauri-apps/plugin-opener";
// await openUrl(await qrshareSendUrl(note.body, `${note.slug}.md`));
```

QRShare removes the payload from the address once it has read it, but the
browser may already have recorded the address in its global history, and on a
desktop the address appears on the browser's command line. Some systems also
cut long addresses (about 2,000 characters when an application opens a URL on
Windows), so measure the final address before opening it. Prefer the
`postMessage` handoff for sensitive content where it is available.

To bundle a pinned copy of QRShare into your own product instead of linking to the
hosted app, use the release archives described in
[Self-hosting and Embedding](en-self-hosting.md) (verification, strict Content
Security Policy, licences and origin isolation).

The messages, limits and security rules are described in the
[user guide](en-user-guide.md#exchanging-files-with-other-web-apps) and specified
by the REQ-HANDOFF requirements in the [requirements](requirements.md). To list
your application on this page, open a pull request on the
[QRShare repository](https://github.com/s-celles/QRShare).
