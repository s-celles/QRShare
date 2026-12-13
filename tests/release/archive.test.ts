import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { unzipSync } from "fflate";
import {
  buildInfo,
  buildZip,
  createReleaseArchives,
  listDistFiles,
  sha256sumsLine,
  zipDate,
} from "../../scripts/release/archive";

function fixtureDist(): string {
  const dist = mkdtempSync(join(tmpdir(), "qrshare-archive-"));
  const files: Record<string, string> = {
    "index.html": "<!DOCTYPE html>",
    "main.abc12345.js": "console.log(1)",
    "main.abc12345.js.map": "{}",
    "qrshare.html": "<html>inline</html>",
    "zbar.wasm": "\0asm",
    "LICENSE": "BSD",
    "THIRD-PARTY-NOTICES": "notices",
    "cimbar/LICENSE": "MPL",
    "assets/icon.svg": "<svg/>",
    "assets/shortcuts/scan-96.png": "png",
    "Zeta.txt": "upper case sorts first",
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), content);
  }
  return dist;
}

function isGnuTar(): boolean {
  const result = Bun.spawnSync(["tar", "--version"], { stdout: "pipe", stderr: "pipe" });
  return result.exitCode === 0 && result.stdout.toString().includes("GNU tar");
}

const has = (tool: string) => Bun.which(tool) !== null;
const EPOCH = 1796083200; // 2026-12-01T00:00:00Z

describe("listDistFiles (REQ-REL-010)", () => {
  it("lists files sorted by path, without qrshare.html and source maps", () => {
    expect(listDistFiles(fixtureDist())).toEqual([
      "LICENSE",
      "THIRD-PARTY-NOTICES",
      "Zeta.txt",
      "assets/icon.svg",
      "assets/shortcuts/scan-96.png",
      "cimbar/LICENSE",
      "index.html",
      "main.abc12345.js",
      "zbar.wasm",
    ]);
  });
});

describe("buildZip (REQ-REL-010, REQ-REL-014)", () => {
  const files = new Map<string, Uint8Array>([
    ["index.html", new TextEncoder().encode("<!DOCTYPE html>")],
    ["assets/icon.svg", new TextEncoder().encode("<svg/>")],
  ]);

  it("puts every file under a single qrshare-X.Y.Z/ prefix, in sorted order", () => {
    const zip = buildZip("qrshare-1.2.3/", files, new Date(EPOCH * 1000));
    const entries = unzipSync(zip);
    expect(Object.keys(entries)).toEqual(["qrshare-1.2.3/assets/icon.svg", "qrshare-1.2.3/index.html"]);
    expect(new TextDecoder().decode(entries["qrshare-1.2.3/index.html"])).toBe("<!DOCTYPE html>");
  });

  it("is byte-for-byte reproducible, whatever the time zone", () => {
    const a = buildZip("qrshare-1.2.3/", files, new Date(EPOCH * 1000));
    const b = buildZip("qrshare-1.2.3/", new Map([...files].reverse()), new Date(EPOCH * 1000));
    expect(Bun.hash(a)).toBe(Bun.hash(b));
    // DOS time fields of the first local header (offset 10: time, 12: date) hold UTC 2026-12-01 00:00.
    const view = new DataView(a.buffer, a.byteOffset, a.byteLength);
    expect(view.getUint16(10, true)).toBe(0);
    expect(view.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 1);
  });

  it("maps an epoch to a local Date holding the UTC fields, and clamps before 1980", () => {
    const d = zipDate(EPOCH);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 1, 0]);
    expect(zipDate(0).getFullYear()).toBe(1980);
  });
});

describe("SHA256SUMS (REQ-REL-013)", () => {
  it("writes GNU sha256sum lines", () => {
    const line = sha256sumsLine("a.zip", new TextEncoder().encode("abc"));
    expect(line).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  a.zip\n");
  });
});

describe("buildInfo (REQ-REL-016)", () => {
  it("holds the version, the commit, the build date and the Bun version, with sorted keys", () => {
    const text = buildInfo({ version: "1.2.3", commit: "a".repeat(40), epoch: EPOCH, bunVersion: "1.3.10" });
    expect(JSON.parse(text)).toEqual({
      buildDate: "2026-12-01T00:00:00.000Z",
      bunVersion: "1.3.10",
      commit: "a".repeat(40),
      version: "1.2.3",
    });
    expect(text.endsWith("}\n")).toBe(true);
  });
});

describe.skipIf(!isGnuTar() || !has("gzip"))("createReleaseArchives (REQ-REL-010..014, REQ-REL-016)", () => {
  it("creates matching zip and tar.gz archives and a SHA256SUMS that sha256sum accepts", async () => {
    const dist = fixtureDist();
    const out = mkdtempSync(join(tmpdir(), "qrshare-out-"));
    const opts = { epoch: EPOCH, commit: "b".repeat(40), bunVersion: "1.3.10" };
    const result = await createReleaseArchives("1.2.3", dist, out, opts);
    expect(result.zip).toBe(join(out, "qrshare-dist-1.2.3.zip"));
    expect(result.tarGz).toBe(join(out, "qrshare-dist-1.2.3.tar.gz"));

    // zip content
    const zipped = unzipSync(new Uint8Array(readFileSync(result.zip)));
    const zipPaths = Object.keys(zipped).sort();
    expect(zipPaths.every((p) => p.startsWith("qrshare-1.2.3/"))).toBe(true);
    expect(zipPaths).toContain("qrshare-1.2.3/LICENSE");
    expect(zipPaths).toContain("qrshare-1.2.3/THIRD-PARTY-NOTICES");
    expect(zipPaths).toContain("qrshare-1.2.3/BUILD-INFO.json");
    expect(zipPaths.some((p) => p.endsWith(".map") || p.endsWith("qrshare.html"))).toBe(false);

    // tar.gz holds the same files with the same bytes, owner 0 and fixed modes
    const extracted = mkdtempSync(join(tmpdir(), "qrshare-untar-"));
    expect(Bun.spawnSync(["tar", "-xzf", result.tarGz, "-C", extracted]).exitCode).toBe(0);
    const tarPaths = listDistFiles(extracted);
    expect(tarPaths).toEqual(zipPaths);
    for (const path of zipPaths) expect(new Uint8Array(readFileSync(join(extracted, path)))).toEqual(new Uint8Array(zipped[path]));
    const listing = Bun.spawnSync(["tar", "-tvzf", result.tarGz, "--numeric-owner"], { env: { ...process.env, TZ: "UTC" } }).stdout.toString();
    for (const line of listing.trim().split("\n")) {
      expect(line).toMatch(/^(-rw-r--r--|drwxr-xr-x) 0\/0 /);
      expect(line).toContain("2026-12-01");
    }
    const first = Bun.spawnSync(["tar", "-tzf", result.tarGz]).stdout.toString().trim().split("\n");
    expect(new Set(first.map((p) => p.split("/")[0]))).toEqual(new Set(["qrshare-1.2.3"]));

    // gzip header: no name flag, no timestamp
    const gz = new Uint8Array(readFileSync(result.tarGz));
    expect(gz[3] & 0x08).toBe(0);
    expect([...gz.slice(4, 8)]).toEqual([0, 0, 0, 0]);

    // SHA256SUMS
    const sums = readFileSync(result.sums, "utf8");
    expect(sums).toMatch(/^[0-9a-f]{64} {2}qrshare-dist-1\.2\.3\.tar\.gz\n[0-9a-f]{64} {2}qrshare-dist-1\.2\.3\.zip\n$/);
    if (has("sha256sum")) {
      expect(Bun.spawnSync(["sha256sum", "-c", "SHA256SUMS"], { cwd: out }).exitCode).toBe(0);
    }

    // reproducible
    const again = mkdtempSync(join(tmpdir(), "qrshare-out-"));
    await createReleaseArchives("1.2.3", dist, again, opts);
    expect(readFileSync(join(again, "SHA256SUMS"), "utf8")).toBe(sums);
  }, 60_000);
});
