#!/usr/bin/env bun
/**
 * Strict-CSP smoke test in a real browser (REQ-REL-035, REQ-REL-041), with no
 * browser-automation dependency: an installed Chrome/Chromium runs headless.
 *
 * 1. A copy of dist/ is served from a sub-path (/sub/qrshare/) with the strict
 *    offline policy, plus `report-uri`, on every response (workers and the service
 *    worker included), `X-Content-Type-Options: nosniff` and the right MIME types.
 * 2. The copied index.html gets one extra *external* script, ./__csp-probe.js
 *    (scripts/release/csp-probe.tsx), which reports violations, errors and unhandled
 *    rejections and runs the smoke tour. Nothing is added to src/ or to dist/.
 * 3. The run fails on any CSP report, probe report, failed tour step or timeout.
 *
 * Usage: bun run scripts/release/csp-smoke.ts [dist]   (bun run csp-smoke)
 * Without a browser it skips (exit 0), unless the CI environment variable is set.
 * The browser comes from $CHROME_BIN or $CHROME, the PATH (google-chrome,
 * google-chrome-stable, chromium, chromium-browser), or the Playwright cache.
 */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { homedir, tmpdir } from "os";
import { basename, extname, join, resolve } from "path";

/** The strict offline policy of docs/en-self-hosting.md (REQ-REL-035). */
export const STRICT_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; " +
  "style-src 'self'; img-src 'self' blob: data:; media-src blob:; object-src blob:; frame-src blob:; " +
  "connect-src 'self'";

export const SUB_PATH = "/sub/qrshare/";

/**
 * The documentation pages with diagrams (the user guide) load Mermaid from its CDN
 * (src/ui/components/DocsView.tsx). The strict policy blocks it and the diagram stays
 * as source (REQ-DOC-010): this one `script-src-elem` violation is accepted, once.
 */
export const MERMAID_SCRIPT = "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js";

/** True for the Mermaid violation only, as a probe event or as a report-uri body. */
export function isMermaidViolation(item: unknown): boolean {
  if (!item || typeof item !== "object") return false;
  const o = item as Record<string, unknown>;
  if (o.kind === "violation") return o.directive === "script-src-elem" && o.blockedURI === MERMAID_SCRIPT;
  const report = o["csp-report"] as Record<string, unknown> | undefined;
  return !!report && report["effective-directive"] === "script-src-elem" && report["blocked-uri"] === MERMAID_SCRIPT;
}

/**
 * Pass/fail of a run. With `allowMermaid`, at most one Mermaid violation is accepted
 * from the probe and at most one from report-uri (the same violation, seen twice);
 * anything else fails.
 */
export function judgeSmoke(
  r: Pick<SmokeResult, "reports" | "events" | "failures" | "timedOut">,
  allowMermaid: boolean,
): { ok: boolean; accepted: number } {
  const split = (items: readonly unknown[]) => {
    const mermaid = allowMermaid ? items.filter(isMermaidViolation).length : 0;
    return { mermaid, other: items.length - mermaid };
  };
  const events = split(r.events);
  const reports = split(r.reports);
  const ok =
    !r.timedOut &&
    r.failures.length === 0 &&
    events.other === 0 &&
    reports.other === 0 &&
    events.mermaid <= 1 &&
    reports.mermaid <= 1;
  return { ok, accepted: Math.max(events.mermaid, reports.mermaid) };
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
};

export function mimeType(path: string): string {
  return MIME[extname(path).toLowerCase()] ?? "text/plain; charset=utf-8";
}

/** Chrome or Chromium on this machine, or null. */
export function findChrome(env: Record<string, string | undefined> = process.env): string | null {
  for (const name of ["CHROME_BIN", "CHROME"]) {
    const path = env[name];
    if (path && existsSync(path)) return path;
  }
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const path = Bun.which(name);
    if (path) return path;
  }
  const cache = env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    const dirs = readdirSync(cache).sort().reverse();
    const candidates = [
      ...dirs.filter((d) => /^chromium-\d+$/.test(d)).flatMap((d) => [
        join(cache, d, "chrome-linux64", "chrome"),
        join(cache, d, "chrome-linux", "chrome"),
        join(cache, d, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
      ]),
      ...dirs.filter((d) => d.startsWith("chromium_headless_shell-")).flatMap((d) => [
        join(cache, d, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        join(cache, d, "chrome-linux", "headless_shell"),
      ]),
    ];
    const found = candidates.find((c) => existsSync(c));
    if (found) return found;
  }
  return null;
}

export interface SmokeOptions {
  /** Directory to serve (a built dist/, or a fixture page). */
  dir: string;
  chrome: string;
  /** "tour" runs the full smoke tour; "fixture" only listens (harness self-test). */
  mode?: "tour" | "fixture";
  timeoutMs?: number;
  log?: (line: string) => void;
}

export interface SmokeResult {
  ok: boolean;
  /** Bodies of the report-uri POSTs. */
  reports: unknown[];
  /** Violations, errors and unhandled rejections seen by the probe. */
  events: Record<string, unknown>[];
  steps: string[];
  failures: string[];
  timedOut: boolean;
  /** Mermaid CDN violations accepted (0 or 1, tour mode only). */
  acceptedMermaid: number;
}

/**
 * Bundles the probe with the `bun build` CLI in a child process (Bun.build inside a
 * `bun test` process proved flaky at resolving relative imports).
 */
async function buildProbe(out: string): Promise<void> {
  const proc = Bun.spawn(
    [process.execPath, "build", join(import.meta.dir, "csp-probe.tsx"), "--target=browser", "--format=esm", `--outfile=${out}`],
    { cwd: join(import.meta.dir, "../.."), stdout: "pipe", stderr: "pipe" },
  );
  const [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  if (code !== 0 || !existsSync(out)) throw new Error(`probe build failed:\n${stderr}`);
}

/** Serves a copy of `dir` under the strict policy and runs headless Chrome on it. */
export async function runCspSmoke(opts: SmokeOptions): Promise<SmokeResult> {
  const mode = opts.mode ?? "tour";
  const log = opts.log ?? (() => {});
  const work = mkdtempSync(join(tmpdir(), "qrshare-csp-"));
  const site = join(work, "site");
  const profile = join(work, "profile");
  cpSync(opts.dir, site, { recursive: true });
  await buildProbe(join(site, "__csp-probe.js"));
  const indexPath = join(site, "index.html");
  const html = readFileSync(indexPath, "utf8");
  // An external module script, so the policy allows it; first in <head>, so it listens early.
  const tag = `<script type="module" src="./__csp-probe.js?mode=${mode}"></script>`;
  writeFileSync(indexPath, html.includes("<head>") ? html.replace("<head>", `<head>\n  ${tag}`) : `${tag}\n${html}`);

  const result: SmokeResult = { ok: false, reports: [], events: [], steps: [], failures: [], timedOut: false, acceptedMermaid: 0 };
  let finish: () => void = () => {};
  const done = new Promise<void>((r) => (finish = r));
  const headers = {
    "Content-Security-Policy": `${STRICT_CSP}; report-uri /__csp`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const data = () => JSON.parse(url.searchParams.get("d") ?? "{}") as Record<string, unknown>;
      if (url.pathname === "/__csp") {
        const body = await req.text();
        let parsed: unknown = body;
        try {
          parsed = JSON.parse(body);
        } catch {
          /* keep the raw text */
        }
        result.reports.push(parsed);
        log(`CSP report: ${JSON.stringify(parsed)}`);
        return new Response(null, { status: 204 });
      }
      if (url.pathname === "/__probe") {
        const event = data();
        result.events.push(event);
        log(`probe: ${JSON.stringify(event)}`);
        return new Response(null, { status: 204, headers });
      }
      if (url.pathname === "/__log") {
        log(`step: ${String(data().step)}`);
        return new Response(null, { status: 204, headers });
      }
      if (url.pathname === "/__done") {
        const summary = data() as { steps?: string[]; failures?: string[] };
        result.steps = summary.steps ?? [];
        result.failures = summary.failures ?? [];
        finish();
        return new Response(null, { status: 204, headers });
      }
      if (!url.pathname.startsWith(SUB_PATH)) return new Response("Not found", { status: 404, headers });
      let rel = decodeURIComponent(url.pathname.slice(SUB_PATH.length));
      if (rel === "" || rel.endsWith("/")) rel += "index.html";
      const path = resolve(site, rel);
      if (!path.startsWith(site + "/") || !existsSync(path)) return new Response("Not found", { status: 404, headers });
      return new Response(Bun.file(path), { headers: { ...headers, "Content-Type": mimeType(path) } });
    },
  });

  const headlessShell = /headless[_-]shell/.test(basename(opts.chrome));
  const chrome = Bun.spawn(
    [
      opts.chrome,
      headlessShell ? "--headless" : "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--mute-audio",
      "--lang=en-US",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--user-data-dir=${profile}`,
      `http://127.0.0.1:${server.port}${SUB_PATH}index.html`,
    ],
    { stdout: "ignore", stderr: "ignore" },
  );

  const timeout = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), opts.timeoutMs ?? 120_000));
  const outcome = await Promise.race([done.then(() => "done" as const), timeout]);
  result.timedOut = outcome === "timeout";
  // Late report-uri POSTs.
  await Bun.sleep(500);
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  rmSync(work, { recursive: true, force: true });

  const verdict = judgeSmoke(result, mode === "tour");
  result.ok = verdict.ok;
  result.acceptedMermaid = verdict.accepted;
  return result;
}

if (import.meta.main) {
  const dir = resolve(process.argv[2] ?? "dist");
  if (!existsSync(join(dir, "index.html"))) {
    console.error(`error: ${dir}/index.html not found; run \`bun run build\` first`);
    process.exit(1);
  }
  const chrome = findChrome();
  if (!chrome) {
    const message = "No Chrome/Chromium found (set CHROME_BIN, or install google-chrome or chromium)";
    if (process.env.CI) {
      console.error(`error: ${message}; the CSP smoke test cannot be skipped in CI`);
      process.exit(1);
    }
    console.log(`csp-smoke: skipped. ${message}.`);
    process.exit(0);
  }
  console.log(`csp-smoke: ${chrome}\ncsp-smoke: serving ${dir} at ${SUB_PATH} under: ${STRICT_CSP}`);
  const result = await runCspSmoke({ dir, chrome, log: (line) => console.log(`  ${line}`) });
  for (const line of result.steps) console.log(`  ${line}`);
  if (result.timedOut) console.error("error: the smoke tour timed out");
  if (!result.ok) {
    console.error(
      `csp-smoke: FAILED (${result.reports.length} CSP report(s), ${result.events.length} probe event(s), ` +
        `${result.failures.length} failed step(s))`,
    );
    process.exit(1);
  }
  const accepted = result.acceptedMermaid ? `; accepted: the Mermaid CDN script blocked on /guide (${MERMAID_SCRIPT})` : "";
  console.log(`csp-smoke: passed (${result.steps.length} steps, no other CSP violation${accepted})`);
}
