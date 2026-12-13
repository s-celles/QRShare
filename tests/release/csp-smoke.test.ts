/**
 * Self-test of the headless-Chrome CSP harness (REQ-REL-035): it must flag a page
 * that breaks the strict policy, including inside a worker, and pass a clean one.
 * Skipped when no Chrome/Chromium is installed.
 */
import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { MERMAID_SCRIPT, STRICT_CSP, findChrome, isMermaidViolation, judgeSmoke, mimeType, runCspSmoke } from "../../scripts/release/csp-smoke";

const chrome = findChrome();

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "qrshare-csp-fixture-"));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

const page = (body: string) => `<!DOCTYPE html>\n<html>\n<head>\n<title>fixture</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

describe("CSP smoke harness", () => {
  it("serves the strict offline policy with the right MIME types", () => {
    expect(STRICT_CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(STRICT_CSP).not.toContain("unsafe-inline");
    expect(STRICT_CSP).toContain("connect-src 'self'");
    expect(mimeType("zbar.wasm")).toBe("application/wasm");
    expect(mimeType("main.abc.js")).toStartWith("text/javascript");
    expect(mimeType("manifest.webmanifest")).toBe("application/manifest+json");
  });
});

describe("the single accepted violation: Mermaid from its CDN on documentation pages (REQ-REL-035, REQ-DOC-010)", () => {
  const probe = { kind: "violation", directive: "script-src-elem", blockedURI: MERMAID_SCRIPT, source: ":0:0", sample: "" };
  const report = { "csp-report": { "effective-directive": "script-src-elem", "blocked-uri": MERMAID_SCRIPT } };
  const clean = { reports: [], events: [], failures: [], timedOut: false };

  it("matches only the Mermaid script blocked by script-src-elem", () => {
    expect(isMermaidViolation(probe)).toBe(true);
    expect(isMermaidViolation(report)).toBe(true);
    expect(isMermaidViolation({ ...probe, directive: "script-src" })).toBe(false);
    expect(isMermaidViolation({ ...probe, directive: "style-src-elem" })).toBe(false);
    expect(isMermaidViolation({ ...probe, blockedURI: "https://cdn.jsdelivr.net/npm/other@1/x.js" })).toBe(false);
    expect(isMermaidViolation({ ...probe, blockedURI: `${MERMAID_SCRIPT}?x` })).toBe(false);
    expect(isMermaidViolation({ ...probe, kind: "error" })).toBe(false);
    expect(isMermaidViolation({ "csp-report": { "effective-directive": "connect-src", "blocked-uri": MERMAID_SCRIPT } })).toBe(false);
  });

  it("accepts it once (as a probe event and its report-uri twin) and nothing else", () => {
    expect(judgeSmoke(clean, true)).toEqual({ ok: true, accepted: 0 });
    expect(judgeSmoke({ ...clean, events: [probe], reports: [report] }, true)).toEqual({ ok: true, accepted: 1 });
    expect(judgeSmoke({ ...clean, events: [probe, probe] }, true).ok).toBe(false);
    expect(judgeSmoke({ ...clean, reports: [report, report] }, true).ok).toBe(false);
    expect(judgeSmoke({ ...clean, events: [probe, { ...probe, directive: "style-src-attr" }] }, true).ok).toBe(false);
    expect(judgeSmoke({ ...clean, events: [probe] }, false).ok).toBe(false);
    expect(judgeSmoke({ ...clean, timedOut: true }, true).ok).toBe(false);
    expect(judgeSmoke({ ...clean, failures: ["x"] }, true).ok).toBe(false);
  });
});

describe.skipIf(!chrome)("CSP smoke harness in Chrome (REQ-REL-035)", () => {
  it("fails on an inline style attribute", async () => {
    const dir = fixture({ "index.html": page('<p style="color:red">inline style</p>') });
    const result = await runCspSmoke({ dir, chrome: chrome!, mode: "fixture", timeoutMs: 30_000 });
    expect(result.timedOut).toBe(false);
    expect(result.ok).toBe(false);
    const all = JSON.stringify([result.reports, result.events]);
    expect(all).toContain("style-src");
  }, 60_000);

  it("fails on eval inside a worker (reported through report-uri)", async () => {
    const dir = fixture({
      "index.html": page('<script type="module" src="./main.js"></script>'),
      "main.js": 'new Worker("./worker.js");\n',
      "worker.js": 'try { eval("1 + 1"); } catch (e) { /* blocked */ }\n',
    });
    const result = await runCspSmoke({ dir, chrome: chrome!, mode: "fixture", timeoutMs: 30_000 });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result.reports)).toContain("script-src");
  }, 60_000);

  it("passes a page that follows the policy", async () => {
    const dir = fixture({
      "index.html": page('<link rel="stylesheet" href="./s.css"><p class="x">clean</p><script type="module" src="./main.js"></script>'),
      "s.css": ".x { color: green; }\n",
      "main.js": 'document.querySelector(".x").style.fontWeight = "bold";\n',
    });
    const result = await runCspSmoke({ dir, chrome: chrome!, mode: "fixture", timeoutMs: 30_000 });
    expect({ reports: result.reports, events: result.events, timedOut: result.timedOut }).toEqual({
      reports: [],
      events: [],
      timedOut: false,
    });
    expect(result.ok).toBe(true);
  }, 60_000);
});
