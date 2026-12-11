/**
 * Static strict-CSP checks (option A of the release-archive design): what can be
 * proved without a browser about dist/ and src/ (REQ-REL-030..034, REQ-REL-040).
 * The headless-Chrome smoke test (scripts/release/csp-smoke.ts) covers run time.
 */
import { beforeAll, describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { DOC_PAGES } from "../../src/ui/docs";
import { markdownToHtml } from "../../src/ui/markdown";
import { renderPasteSafely } from "../../src/paste/markdown";
import { renderReceivedMarkdown } from "../../src/ui/markdown-preview";
import { ROOT, builtDist } from "./helpers/build";

function filesUnder(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

/**
 * Code in third-party bundles that would break a strict CSP if it ran, but does not run
 * in the browsers QRShare supports. Each pattern matches the exact minified code; an
 * entry masks only the forbidden constructs that lie inside the span it matches.
 */
const DIST_ALLOW_LIST: { pattern: RegExp; reason: string }[] = [
  {
    // Preact sets `style.cssText` only for a *string* style prop; QRShare passes objects
    // only (enforced on src/ below), which Preact applies property by property.
    pattern: /typeof \w+=="string"\)\w+\.style\.cssText=\w+/g,
    reason: "Preact string-style branch, unused",
  },
  {
    // Preact clears a previous *string* style before applying an object; never a string here.
    pattern: /typeof \w+=="string"&&\(\w+\.style\.cssText=\w+=""\)/g,
    reason: "Preact string-style reset, unused",
  },
  {
    // function-bind polyfill (inside mqtt's prebuilt bundle, through @jspm/core): used
    // only when Function.prototype.bind is missing, which no supported browser lacks.
    pattern: /Function\("binder","return function \("/g,
    reason: "function-bind polyfill, native bind is used",
  },
  {
    // regenerator-runtime fallback, only when globalThis is not an object.
    pattern: /Function\("r","regeneratorRuntime = r"\)/g,
    reason: "regenerator-runtime fallback, globalThis exists",
  },
];

/** Constructs forbidden in the scripts of dist/ (REQ-REL-031, REQ-REL-032). */
const DIST_FORBIDDEN: { name: string; pattern: RegExp }[] = [
  { name: "eval", pattern: /(?<![\w$.])eval\s*\(/g },
  // Indirect eval: (0,eval)(…), globalThis.eval(…), window["eval"](…)…
  { name: "indirect eval", pattern: /\(\s*\d+\s*,\s*eval\s*\)\s*\(/g },
  { name: "indirect eval", pattern: /\b(?:globalThis|window|self|global|frames|top|parent)\s*\.\s*eval\s*\(/g },
  { name: "indirect eval", pattern: /\[\s*["'`]eval["'`]\s*\]\s*\(/g },
  { name: "Function constructor", pattern: /(?<![\w$.])(?:new\s+)?Function\s*\(/g },
  { name: "string timer", pattern: /\bset(?:Timeout|Interval)\(\s*["'`]/g },
  { name: "style attribute", pattern: /setAttribute\(\s*["'`]style["'`]/g },
  { name: "style element", pattern: /createElement\(\s*["'`]style["'`]/g },
  { name: "cssText", pattern: /\.cssText\s*=/g },
];

/** Forbidden constructs in `source`, except those inside a span matched by `allow`. */
function violations(source: string, file: string, allow = DIST_ALLOW_LIST): string[] {
  const allowed = allow.flatMap((a) =>
    [...source.matchAll(new RegExp(a.pattern.source, "g"))].map((m) => [m.index!, m.index! + m[0].length] as const),
  );
  const found: string[] = [];
  for (const { name, pattern } of DIST_FORBIDDEN) {
    for (const match of source.matchAll(pattern)) {
      const start = match.index!;
      const end = start + match[0].length;
      if (allowed.some(([a, b]) => start >= a && end <= b)) continue;
      const context = source.slice(Math.max(0, start - 60), end + 60).replace(/\s+/g, " ");
      found.push(`${file}: ${name}: …${context}…`);
    }
  }
  return found;
}

describe("the dist/ script scanner", () => {
  it("catches direct and indirect eval, the Function constructor and string timers", () => {
    for (const code of [
      'eval("1")',
      'x=(0,eval)("1")',
      'globalThis.eval("1")',
      "window.eval(code)",
      "self.eval(code)",
      'window["eval"](code)',
      'new Function("a","return a")',
      'Function("return this")()',
      'setTimeout("alert(1)", 1)',
      'el.setAttribute("style","color:red")',
      'document.createElement("style")',
      'el.style.cssText="color:red"',
    ]) {
      expect({ code, found: violations(code, "x.js").length }).toEqual({ code, found: 1 });
    }
    for (const code of ["evaluate(x)", "obj.eval2(x)", "myFunction(x)", "setTimeout(fn, 1)", "el.style.color='red'"]) {
      expect({ code, found: violations(code, "x.js") }).toEqual({ code, found: [] });
    }
  });

  it("masks only the exact span an allow-list entry matches", () => {
    const preact = 'if(typeof I=="string")A.style.cssText=I;';
    expect(violations(preact, "x.js")).toEqual([]);
    // A forbidden call right next to an allowed one is still reported.
    expect(violations(`${preact}eval("1")`, "x.js")).toHaveLength(1);
    expect(violations('Function("binder","return function (");Function("x")', "x.js")).toHaveLength(1);
  });
});

/** Attributes of every tag in `html` that a strict CSP (or REQ-REL-033) rejects. */
function unsafeTags(html: string): string[] {
  const bad: string[] = [];
  if (/<style[\s>]/i.test(html)) bad.push("<style> element");
  for (const [tag] of html.matchAll(/<[a-z][^>]*>/gi)) {
    if (/\sstyle\s*=/i.test(tag) || /\son[a-z]+\s*=/i.test(tag)) bad.push(tag);
  }
  return bad;
}

describe("dist/ under a strict CSP", () => {
  let dist = "";
  beforeAll(async () => {
    dist = await builtDist();
  }, 120_000);

  it("index.html has no inline script, style or handler, and only relative URLs (REQ-REL-030, REQ-REL-040)", () => {
    const html = readFileSync(join(dist, "index.html"), "utf8");
    for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      expect(attrs).toMatch(/\ssrc="/);
      expect(body.trim()).toBe("");
    }
    expect(html).not.toMatch(/<style[\s>]/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/javascript:/i);
    const urls = [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(4);
    for (const url of urls) expect(url).not.toMatch(/^(\/|[a-z][a-z0-9+.-]*:)/i);
  });

  it("scripts call no eval, Function constructor, string timer or style setter (REQ-REL-031, REQ-REL-032)", () => {
    const scripts = filesUnder(dist, /\.js$/);
    expect(scripts.some((f) => f.endsWith("sw.js"))).toBe(true);
    expect(scripts.some((f) => f.includes("cimbar/"))).toBe(true);
    const found = scripts.flatMap((f) => violations(readFileSync(f, "utf8"), relative(dist, f)));
    expect(found).toEqual([]);
  });

  it("the allow-list still matches something (remove entries that no longer apply)", () => {
    const all = filesUnder(dist, /\.js$/).map((f) => readFileSync(f, "utf8")).join("\n");
    for (const entry of DIST_ALLOW_LIST) expect({ entry: entry.reason, found: entry.pattern.test(all) }).toEqual({ entry: entry.reason, found: true });
  });

  it("the manifest and the service-worker precache list use relative URLs (REQ-REL-040)", () => {
    const manifest = JSON.parse(readFileSync(join(dist, "manifest.webmanifest"), "utf8"));
    const urls: string[] = [];
    const walk = (value: unknown, key = "") => {
      // `id` is the app's identity (REQ-PLT-017), never fetched.
      if (typeof value === "string" && ["src", "url", "start_url", "scope", "action"].includes(key)) urls.push(value);
      else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
      else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, k);
    };
    walk(manifest);
    expect(urls.length).toBeGreaterThan(10);
    for (const url of urls) expect(url).not.toMatch(/^(\/|[a-z][a-z0-9+.-]*:)/i);

    const sw = readFileSync(join(ROOT, "src/sw.ts"), "utf8");
    const precache = /const PRECACHE_URLS = \[([\s\S]*?)\];/.exec(sw)![1];
    const entries = [...precache.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(entries.length).toBeGreaterThan(5);
    for (const entry of entries) expect(entry.startsWith("./")).toBe(true);
  });
});

describe("src/ under a strict CSP (REQ-REL-032, REQ-REL-034)", () => {
  const sources = filesUnder(join(ROOT, "src"), /\.(ts|tsx|js)$/).map((path) => ({
    file: relative(ROOT, path),
    code: readFileSync(path, "utf8")
      // Drop comments, which may mention the forbidden constructs.
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:\\])\/\/.*$/gm, "$1"),
  }));

  it("sets no style through strings", () => {
    const found: string[] = [];
    for (const { file, code } of sources) {
      for (const pattern of [
        /\bstyle\s*=\s*["'`]/g, // style="…" in JSX or an HTML string
        /\bstyle\s*=\s*\{\s*(?!\{)["'`]/g, // style={"…"}
        /\bstyle\s*=\s*\{\s*`/g,
        /\.style\.cssText/g,
        /setAttribute\(\s*["'`]style["'`]/g,
        /createElement\(\s*["'`]style["'`]/g,
      ]) {
        for (const m of code.matchAll(pattern)) found.push(`${file}: ${m[0]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("never fetches blob: or data: URLs; the only fetch() calls are the service worker's", () => {
    const found: string[] = [];
    for (const { file, code } of sources) {
      for (const m of code.matchAll(/\b(?:fetch|doFetch)\(([^)]*)\)/g)) {
        const arg = m[1];
        if (/blob:|data:|createObjectURL|downloadUrl|dataUrl|objectUrl|\.url\b|\burl$/i.test(arg)) found.push(`${file}: ${m[0]}`);
        if (/\bfetch\(/.test(m[0]) && !(file === "src/sw.ts" && arg === "request")) found.push(`${file}: ${m[0]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("writes no inline event handler or javascript: URL in HTML strings", () => {
    const found: string[] = [];
    for (const { file, code } of sources) {
      for (const m of code.matchAll(/\bon[a-z]+=\\?["']|javascript:/gi)) found.push(`${file}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });
});

describe("injected HTML (REQ-REL-033)", () => {
  const HOSTILE = [
    '<p style="color:red">x</p>',
    "<style>body{display:none}</style>",
    "<img src=x onerror=alert(1)>",
    '<a href="#" onclick="alert(1)">x</a>',
    "<div style='x'>y</div>",
    "[x](javascript:alert(1))",
    '![i](https://example.org/i.png "t" style="x")',
    "<svg onload=alert(1)></svg>",
    "```\n<style>x</style>\n```",
    "| a | b |\n|:-:|--:|\n| 1 | 2 |",
    "<details open ontoggle=alert(1)>",
    "*a* **b** `c` <b style=x>d</b>",
  ];

  it("renders every documentation page without style, <style> or handlers", () => {
    for (const page of DOC_PAGES) {
      for (const content of Object.values(page.content)) {
        expect({ page: page.slug, bad: unsafeTags(markdownToHtml(content!)) }).toEqual({ page: page.slug, bad: [] });
      }
    }
  });

  it("renders hostile Markdown inertly in pastes and file previews", () => {
    for (const source of HOSTILE) {
      const paste = renderPasteSafely(source, () => ({ kind: "missing" }), { origin: "https://app.example" });
      if (paste !== null) expect({ source, bad: unsafeTags(paste) }).toEqual({ source, bad: [] });
      const preview = renderReceivedMarkdown(source, { origin: "https://app.example" });
      if (preview !== null) expect({ source, bad: unsafeTags(preview) }).toEqual({ source, bad: [] });
    }
  });
});
