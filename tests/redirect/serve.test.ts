import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";

// scripts/serve-legacy.ts: the local stand-in for GitHub Pages used by the manual checks.
const ROOT = resolve(import.meta.dir, "../..");
let dir: string;
let server: ReturnType<typeof Bun.spawn>;
let base: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "qrshare-serve-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "INDEX");
  writeFileSync(join(dir, "404.html"), "NOT FOUND PAGE");
  writeFileSync(join(dir, "sw.js"), "/* sw */");
  writeFileSync(join(dir, "manifest.webmanifest"), "{}");
  writeFileSync(join(dir, "assets", "icon.svg"), "<svg/>");
  writeFileSync(join(tmpdir(), "outside-secret.txt"), "SECRET");
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://localhost:${port}`;
  server = Bun.spawn(["bun", "run", "scripts/serve-legacy.ts", "--root", dir, "--port", String(port)], { cwd: ROOT, stdout: "pipe" });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${base}/QRShare/`);
      return;
    } catch {
      await Bun.sleep(50);
    }
  }
  throw new Error("server did not start");
});

afterAll(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
  rmSync(join(tmpdir(), "outside-secret.txt"), { force: true });
});

describe("serve-legacy", () => {
  it("serves the directory at /QRShare/ with the right MIME types", async () => {
    const index = await fetch(`${base}/QRShare/`);
    expect(index.status).toBe(200);
    expect(await index.text()).toBe("INDEX");
    expect(index.headers.get("content-type")).toContain("text/html");
    expect((await fetch(`${base}/QRShare/sw.js`)).headers.get("content-type")).toContain("text/javascript");
    expect((await fetch(`${base}/QRShare/manifest.webmanifest`)).headers.get("content-type")).toBe("application/manifest+json");
    expect((await fetch(`${base}/QRShare/assets/icon.svg`)).headers.get("content-type")).toBe("image/svg+xml");
  });

  it("redirects /QRShare to /QRShare/", async () => {
    const res = await fetch(`${base}/QRShare?x=1`, { redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/QRShare/?x=1");
  });

  it("answers a missing path with 404.html and status 404", async () => {
    const res = await fetch(`${base}/QRShare/does/not/exist?x=1`);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("NOT FOUND PAGE");
  });

  it("answers POST with 405, like GitHub Pages", async () => {
    expect((await fetch(`${base}/QRShare/`, { method: "POST", body: "x" })).status).toBe(405);
  });

  it("never serves a file outside the root", async () => {
    const res = await fetch(`${base}/QRShare/..%2Foutside-secret.txt`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("SECRET");
    expect((await fetch(`${base}/index.html`)).status).toBe(404);
  });
});
