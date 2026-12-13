import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import { join, relative, resolve } from "path";

const ROOT = resolve(import.meta.dir, "../..");
let out: string;
let buildLog = "";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [relative(out, path)];
  });
}
const read = (name: string) => readFileSync(join(out, name), "utf8");
const sha256 = (name: string) => createHash("sha256").update(readFileSync(join(out, name))).digest("hex");
/** Every src= and href= value of a page. */
const urls = (html: string) => [...html.matchAll(/\s(?:src|href)="([^"]*)"/g)].map((m) => m[1]);

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), "qrshare-redirect-build-"));
  const result = Bun.spawnSync(["bun", "run", "scripts/build.ts", "--outdir", out], { cwd: ROOT });
  buildLog = result.stdout.toString() + result.stderr.toString();
  if (result.exitCode !== 0) throw new Error(`build failed:\n${buildLog}`);
});

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

describe("build output", () => {
  it("contains exactly the redirect site, without warnings", () => {
    expect(files(out).sort()).toEqual(
      [
        "404.html",
        "assets/icon-192.png",
        "assets/icon-512.png",
        "assets/icon-maskable-192.png",
        "assets/icon-maskable-512.png",
        "assets/icon.svg",
        "index.html",
        "manifest.webmanifest",
        "redirect.css",
        "redirect.js",
        "sw.js",
      ].sort(),
    );
    expect(buildLog).not.toMatch(/warn/i);
  });

  it("refuses to clean the repository or a source folder", () => {
    for (const dir of [ROOT, join(ROOT, "src"), join(ROOT, "tests"), join(ROOT, "docs"), join(ROOT, "assets"), join(ROOT, "scripts"), resolve(ROOT, "..")]) {
      const result = Bun.spawnSync(["bun", "run", "scripts/build.ts", "--outdir", dir], { cwd: ROOT });
      expect(result.exitCode).not.toBe(0);
    }
    expect(statSync(join(ROOT, "src/redirect/target.ts")).isFile()).toBe(true);
  });
});

describe("redirect pages (REQ-MOV-002, REQ-MOV-005..008, REQ-MOV-026, REQ-MOV-033)", () => {
  for (const page of ["index.html", "404.html"]) {
    describe(page, () => {
      it("has no inline script, style or event handler (REQ-MOV-006)", () => {
        const html = read(page);
        const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
        expect(scripts.length).toBe(1);
        for (const [, attrs, body] of scripts) {
          expect(attrs).toMatch(/\ssrc="/);
          expect(body.trim()).toBe("");
        }
        expect(html).not.toMatch(/<style/i);
        expect(html).not.toMatch(/\sstyle=/i);
        expect(html).not.toMatch(/\son[a-z]+\s*=/i);
        expect(html).not.toMatch(/javascript:/i);
        expect(html).not.toContain("{{");
      });

      it("carries the CSP, canonical, manifest link and noscript refresh", () => {
        const html = read(page);
        expect(html).toContain(
          `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'">`,
        );
        expect(html).toContain(`<link rel="canonical" href="https://qrsharix.github.io/">`);
        expect(html).toMatch(/<link rel="manifest" href="(\/QRShare\/)?manifest\.webmanifest">/);
        expect(html).toMatch(/<noscript><meta http-equiv="refresh" content="0; url=https:\/\/qrsharix\.github\.io\/"><\/noscript>/);
        expect(html).toContain(`<a href="https://qrsharix.github.io/">https://qrsharix.github.io/</a>`);
        expect(html).toMatch(/<section id="notice"[^>]* hidden>/);
      });
    });
  }

  it("uses relative URLs in index.html", () => {
    for (const u of urls(read("index.html"))) expect(u.startsWith("https://") || !/^[/\\]/.test(u)).toBe(true);
  });

  it("uses /QRShare/ or https:// URLs only in 404.html, served at any depth", () => {
    for (const u of urls(read("404.html"))) expect(u.startsWith("/QRShare/") || u.startsWith("https://")).toBe(true);
    expect(read("404.html")).toContain(`src="/QRShare/redirect.js"`);
  });

  it("serves the same page as index.html and 404.html apart from the URL base", () => {
    expect(read("404.html").replaceAll("/QRShare/", "")).toBe(read("index.html"));
  });

  it("never registers a service worker, logs or uses storage events in redirect.js (REQ-MOV-008, REQ-MOV-026)", () => {
    const js = read("redirect.js");
    expect(js).not.toContain("serviceWorker");
    expect(js).not.toContain("console");
    expect(js).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    expect(js).toContain("qrsharix.github.io");
  });
});

describe("final service worker (REQ-MOV-020, REQ-MOV-024)", () => {
  it("is a classic script with install and activate listeners only", () => {
    const js = read("sw.js");
    expect(js).not.toMatch(/(^|[;\s}])(import|export)\b[\s{*"']/);
    expect(js).not.toMatch(/\bimport\(/);
    const listeners = [...js.matchAll(/addEventListener\(\s*["'`]([a-z]+)["'`]/g)].map((m) => m[1]);
    expect(listeners.sort()).toEqual(["activate", "install"]);
    expect(js).not.toMatch(/onfetch|onmessage|onpush|onsync/);
    expect(js).toContain("skipWaiting");
    expect(js).toContain("unregister");
    expect(js).not.toMatch(/\.open\(|\.put\(|addAll\(/); // caches nothing
    expect(js).not.toMatch(/navigate\(|matchAll\(/); // no forced reload (REQ-MOV-023)
  });
});

describe("legacy manifest (REQ-MOV-030..032)", () => {
  const manifest = () => JSON.parse(read("manifest.webmanifest"));

  it("keeps the install identity and appearance", () => {
    const m = manifest();
    expect(m.id).toBe("/QRShare/");
    expect(m.start_url).toBe("./");
    expect(m.scope).toBe("./");
    expect(m.display).toBe("standalone");
    expect(m.name).toBe("QRShare");
    expect(m.short_name).toBe("QRShare");
    expect(m.theme_color).toBe("#1f5fbf");
    expect(m.background_color).toBe("#f4f6f9");
    expect(m.icons.map((i: { src: string; purpose: string }) => `${i.src} ${i.purpose}`)).toEqual([
      "assets/icon.svg any",
      "assets/icon-192.png any",
      "assets/icon-512.png any",
      "assets/icon-maskable-192.png maskable",
      "assets/icon-maskable-512.png maskable",
    ]);
  });

  it("drops the share target, shortcuts, screenshots, launch handler and display override", () => {
    const m = manifest();
    for (const key of ["share_target", "shortcuts", "screenshots", "launch_handler", "display_override"]) expect(m[key]).toBeUndefined();
  });

  it("keeps qrshare_handoff unchanged", () => {
    expect(manifest().qrshare_handoff).toEqual({ versions: [1, 2], features: ["mode", "reply-opener", "send-file-fragment"] });
  });

  it("ships the icons with the bytes of c231a20", () => {
    expect({
      "assets/icon.svg": sha256("assets/icon.svg"),
      "assets/icon-192.png": sha256("assets/icon-192.png"),
      "assets/icon-512.png": sha256("assets/icon-512.png"),
      "assets/icon-maskable-192.png": sha256("assets/icon-maskable-192.png"),
      "assets/icon-maskable-512.png": sha256("assets/icon-maskable-512.png"),
    }).toEqual({
      "assets/icon.svg": "722a429feb6bd8307720298af73614fb8b5d34c0a463c23247da417b9e0e0912",
      "assets/icon-192.png": "88b1822a51d51caa9b5289b60ed7e79cae9ad40e5f6769ec6f058cac6701be7c",
      "assets/icon-512.png": "0144176dcf3a1980e74aec01c28a985705b9bd44d5b1d1ac6b780c2e0406f1ca",
      "assets/icon-maskable-192.png": "742a687ab774a56e4f25c60eef8240d95c3d1ab688c3b676976bdc038ff747a6",
      "assets/icon-maskable-512.png": "0017fabcb71766d54133294ff956fadec67503cf248ded7b35d344addcbbd074",
    });
  });
});
