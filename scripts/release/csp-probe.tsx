/**
 * Browser side of the strict-CSP smoke test (scripts/release/csp-smoke.ts).
 *
 * Bundled by the harness and served as `./__csp-probe.js` next to a *copy* of dist/;
 * never part of the shipped build. It reports every `securitypolicyviolation`, error
 * and unhandled rejection to the harness, then runs the smoke tour (REQ-REL-035):
 * every top-level route, a QR code created and sent (encode worker), the QR receiver
 * with a fake camera (decode worker), both CIMBAR workers, and the file preview of a
 * text, PNG, PDF and Markdown file (QRShare's own FilePreview component, rendered
 * under the page's policy).
 *
 * `?mode=fixture` (on the script URL) only listens for a moment: used to prove that
 * the harness detects violations.
 */
import { render } from "preact";
import { FilePreview } from "../../src/ui/components/FilePreview";
import { en } from "../../src/ui/translations/en";

const mode = new URL(import.meta.url).searchParams.get("mode") ?? "tour";

/**
 * Sends a message to the harness. A GET with the JSON in the query string: QRShare's
 * service worker takes every POST for a share-target submission, and it passes GET
 * requests through to the network.
 */
function post(path: string, body: unknown): Promise<unknown> {
  const url = `${path}?d=${encodeURIComponent(JSON.stringify(body))}`;
  return fetch(url, { cache: "no-store" }).catch(() => undefined);
}

const report = (kind: string, detail: Record<string, unknown>) => post("/__probe", { kind, ...detail });

document.addEventListener("securitypolicyviolation", (e) => {
  void report("violation", {
    directive: e.effectiveDirective,
    blockedURI: e.blockedURI,
    source: `${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`,
    sample: e.sample,
  });
});
window.addEventListener("error", (e) => {
  void report("error", { message: String(e.message), source: `${e.filename}:${e.lineno}:${e.colno}` });
});
window.addEventListener("unhandledrejection", (e) => {
  const reason = e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : String(e.reason);
  void report("unhandledrejection", { message: reason });
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(what: string, check: () => T | null | undefined | false, timeoutMs = 10_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

const failures: string[] = [];
const steps: string[] = [];

async function step(name: string, fn: () => Promise<void>): Promise<void> {
  void post("/__log", { step: name });
  try {
    await fn();
    steps.push(`ok   ${name}`);
  } catch (error) {
    const message = `${name}: ${error instanceof Error ? error.message : String(error)}`;
    failures.push(message);
    steps.push(`FAIL ${message}`);
  }
}

function go(route: string): void {
  location.hash = `#${route}`;
}

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);

function buttonWithText(text: string): HTMLButtonElement | null {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text) ?? null;
}

/**
 * Every top-level route of src/ui/router.ts. The network views (WebRTC, collaboration,
 * paste board, audio session) are only opened, never joined: joining would contact
 * relays, outside the strict offline policy (REQ-REL-036). /guide loads Mermaid from
 * its CDN, the one violation the harness accepts.
 */
const ROUTES = [
  "/",
  "/scan",
  "/scan/auto",
  "/create",
  "/create/url",
  "/send",
  "/send/qr",
  "/send/cimbar",
  "/send/audio",
  "/send/share",
  "/receive/qr",
  "/receive/cimbar",
  "/receive/audio",
  "/paste/verify",
  "/settings",
  "/settings/webrtc",
  "/docs",
  "/guide",
  "/about",
  "/audio/session",
  "/send/webrtc",
  "/receive/webrtc",
  "/collab",
  "/paste",
];

// A 1×1 PNG, a minimal PDF and a Markdown file with frontmatter, table, links and a remote image.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const PDF =
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
const MARKDOWN =
  '---\ntitle: "CSP smoke"\n---\n# Heading\n\n| a | b |\n|:-:|--:|\n| 1 | 2 |\n\n[link](https://example.org) ' +
  "![remote](https://example.org/i.png)\n\n<p style=\"color:red\" onclick=\"x()\">html is text</p>\n";

async function previews(): Promise<void> {
  const host = document.createElement("div");
  host.id = "csp-probe-previews";
  // First in the page, so the (lazy-loaded) image is in view.
  document.body.prepend(host);
  const files: [string, Blob][] = [
    ["notes.txt", new Blob(["plain text"], { type: "text/plain" })],
    ["pixel.png", new Blob([PNG], { type: "image/png" })],
    ["doc.pdf", new Blob([PDF])],
    ["readme.md", new Blob([MARKDOWN])],
  ];
  const urls = files.map(([, blob]) => URL.createObjectURL(blob));
  render(
    <div>
      {files.map(([name, blob], i) => (
        <FilePreview key={name} url={urls[i]} blob={blob} filename={name} />
      ))}
    </div>,
    host,
  );
  await waitFor("text preview", () => $(".file-preview-text pre")?.textContent === "plain text");
  await waitFor("image preview", () => {
    const img = $<HTMLImageElement>(".file-preview-media img");
    return img?.complete && img.naturalWidth === 1;
  });
  await waitFor("PDF preview", () => $<HTMLObjectElement>(".file-preview-pdf object")?.data.startsWith("blob:"));
  await waitFor("Markdown preview", () => $(".file-preview-markdown table") && $(".file-frontmatter"));
  await sleep(1000);
  render(null, host);
  host.remove();
  urls.forEach((u) => URL.revokeObjectURL(u));
}

async function tour(): Promise<void> {
  await waitFor("the app", () => ($("#app")?.children.length ?? 0) > 0, 15_000);

  for (const route of ROUTES) {
    await step(`route ${route}`, async () => {
      go(route);
      await sleep(700);
      await waitFor(`content of ${route}`, () => ($("#app")?.textContent?.trim().length ?? 0) > 0);
    });
  }

  await step("create a QR code and send it (encode worker)", async () => {
    go("/create");
    const input = await waitFor("#qr-text", () => $<HTMLTextAreaElement>("#qr-text"));
    input.value = "QRShare strict CSP smoke test";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await waitFor("the QR image", () => $<HTMLImageElement>(".qr-image")?.src.startsWith("data:image/png"));
    (await waitFor("Send (QR)", () => buttonWithText(en["common.sendQR"]))).click();
    await waitFor("the sender", () => location.hash.startsWith("#/send/qr"));
    const stop = await waitFor("encoding", () => $<HTMLButtonElement>(".stop-btn"), 15_000);
    await waitFor("a QR frame", () => $("canvas, .qr-frame, svg"), 15_000);
    await sleep(1500);
    stop.click();
    await sleep(300);
  });

  await step("scan with the camera (decode worker)", async () => {
    go("/receive/qr?autostart=1");
    await waitFor("the camera", () => $<HTMLVideoElement>("video")?.srcObject, 15_000);
    await sleep(3000);
    go("/");
    await sleep(500);
  });

  await step("CIMBAR sender (send worker)", async () => {
    go("/send/cimbar");
    await waitFor(
      "the CIMBAR encoder",
      () => $(".start-btn") && $(".start-btn")!.textContent?.trim() !== en["cimbar.loading"],
      30_000,
    );
    await sleep(500);
    go("/");
    await sleep(500);
  });

  await step("CIMBAR receiver (receive worker)", async () => {
    go("/receive/cimbar");
    const start = await waitFor("the CIMBAR decoder", () => buttonWithText(en["cimbar.startReceiving"]), 30_000);
    start.click();
    await waitFor("the camera", () => $<HTMLVideoElement>("video")?.srcObject, 15_000);
    await sleep(3000);
    buttonWithText(en["common.stop"])?.click();
    go("/");
    await sleep(500);
  });

  await step("file previews (text, PNG, PDF, Markdown)", previews);
}

async function main(): Promise<void> {
  if (mode === "fixture") {
    await sleep(1500);
  } else {
    await tour();
    // Let late reports (report-uri, workers) arrive.
    await sleep(1500);
  }
  await post("/__done", { mode, steps, failures });
}

void main();
