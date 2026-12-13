import { describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { join } from "path";
import {
  COPIED_COMPONENTS,
  JS_ENTRY_POINTS,
  WASM_ASSETS,
  resolveBuildDate,
  resolveOutDir,
} from "../../scripts/release/build-config";

const ROOT = join(import.meta.dir, "../..");

describe("resolveBuildDate (REQ-REL-015)", () => {
  const now = new Date("2030-05-06T07:08:09.123Z");

  it("uses SOURCE_DATE_EPOCH when it is set", () => {
    expect(resolveBuildDate({ SOURCE_DATE_EPOCH: "1700000000" }, now)).toBe("2023-11-14T22:13:20.000Z");
  });

  it("falls back to the current time without SOURCE_DATE_EPOCH", () => {
    expect(resolveBuildDate({}, now)).toBe(now.toISOString());
    expect(resolveBuildDate({ SOURCE_DATE_EPOCH: "" }, now)).toBe(now.toISOString());
  });

  it("rejects a SOURCE_DATE_EPOCH that is not a whole number of seconds", () => {
    expect(() => resolveBuildDate({ SOURCE_DATE_EPOCH: "yesterday" }, now)).toThrow(/SOURCE_DATE_EPOCH/);
    expect(() => resolveBuildDate({ SOURCE_DATE_EPOCH: "-5" }, now)).toThrow(/SOURCE_DATE_EPOCH/);
  });
});

describe("resolveOutDir", () => {
  const ROOT_DIR = "/home/me/src/QRShare";
  const HOME = "/home/me";
  const out = (env: Record<string, string>, argv: string[]) => resolveOutDir(ROOT_DIR, env, argv, HOME);

  it("defaults to dist/ under the root", () => {
    expect(out({}, [])).toBe(`${ROOT_DIR}/dist`);
  });

  it("honours QRSHARE_DIST and --outdir (the argument wins)", () => {
    expect(out({ QRSHARE_DIST: "/tmp/x" }, [])).toBe("/tmp/x");
    expect(out({ QRSHARE_DIST: "/tmp/x" }, ["--outdir", "/tmp/y"])).toBe("/tmp/y");
    expect(out({}, ["--outdir=/tmp/z/dist"])).toBe("/tmp/z/dist");
    expect(out({}, ["--outdir", "/home/me/builds/qrshare"])).toBe("/home/me/builds/qrshare");
  });

  it("accepts dist/ and dist-<name>/ directly under the repository", () => {
    expect(out({}, ["--outdir", "dist"])).toBe(`${ROOT_DIR}/dist`);
    expect(out({}, ["--outdir=dist-test"])).toBe(`${ROOT_DIR}/dist-test`);
    expect(out({ QRSHARE_DIST: `${ROOT_DIR}/dist-ci` }, [])).toBe(`${ROOT_DIR}/dist-ci`);
  });

  it("refuses the repository, its ancestors, the home directory and /", () => {
    for (const dir of [ROOT_DIR, ".", "..", "../..", "/home/me/src", HOME, "/home", "/", `${ROOT_DIR}/`]) {
      expect(() => out({}, ["--outdir", dir])).toThrow(/Refusing/);
    }
  });

  it("refuses any other directory inside the repository", () => {
    for (const dir of ["src", "docs", "node_modules", "dist/sub", "out", "dist-", "vendor/x", "scripts/../src"]) {
      expect(() => out({}, ["--outdir", dir])).toThrow(/Refusing/);
    }
  });

  it("fails when --outdir has no value", () => {
    expect(() => out({}, ["--outdir"])).toThrow(/--outdir needs a directory/);
    expect(() => out({}, ["--outdir="])).toThrow(/--outdir needs a directory/);
    expect(() => out({}, ["--outdir", "--minify"])).toThrow(/--outdir needs a directory/);
  });
});

describe("assets copied into dist/ (REQ-REL-021, REQ-REL-024)", () => {
  it("lists only zbar.wasm as a WebAssembly asset, and it exists", () => {
    expect(WASM_ASSETS.map((a) => a.dest)).toEqual(["zbar.wasm"]);
    for (const asset of WASM_ASSETS) {
      expect(existsSync(join(ROOT, "node_modules", asset.pkg, asset.file))).toBe(true);
    }
  });

  it("declares the libcimbar runtime with its licence text and files", () => {
    const cimbar = COPIED_COMPONENTS.find((c) => c.name === "libcimbar");
    expect(cimbar).toBeDefined();
    expect(cimbar!.license).toBe("MPL-2.0");
    expect(existsSync(join(ROOT, cimbar!.licenseFile))).toBe(true);
    for (const file of cimbar!.files) {
      expect(existsSync(join(ROOT, "vendor/libcimbar", file.replace(/^cimbar\//, "")))).toBe(true);
    }
    expect(cimbar!.files.some((f) => f.endsWith(".wasm"))).toBe(true);
  });

  it("lists entry points that exist", () => {
    for (const group of Object.values(JS_ENTRY_POINTS)) {
      for (const entry of group) expect(existsSync(join(ROOT, entry))).toBe(true);
    }
  });
});
