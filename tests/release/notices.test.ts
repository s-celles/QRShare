import { beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { COPIED_COMPONENTS, WASM_ASSETS } from "../../scripts/release/build-config";
import {
  checkWasmAttribution,
  collectNotices,
  packagesFromMetafileInputs,
  renderNotices,
  resolvePackageNotice,
  type NoticeEntry,
} from "../../scripts/release/notices";
import { ROOT, builtDist, metafileInputs } from "./helpers/build";

function fixtureRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "qrshare-notices-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const pkgJson = (name: string, version: string, license = "MIT", repository = `https://example.org/${name}`) =>
  JSON.stringify({ name, version, license, repository: { type: "git", url: `git+${repository}.git` } });

describe("packagesFromMetafileInputs (REQ-REL-020)", () => {
  it("keeps the last node_modules/<pkg> segment, with scopes and nesting", () => {
    expect(
      packagesFromMetafileInputs([
        "src/main.tsx",
        "node_modules/preact/dist/preact.mjs",
        "node_modules/preact/hooks/dist/hooks.mjs",
        "node_modules/@preact/signals/dist/signals.mjs",
        "node_modules/trystero/node_modules/@noble/secp256k1/index.js",
        "../other/node_modules/fflate/esm/browser.js",
        "/abs/path/node_modules/lean-qr/index.mjs",
        "docs/en-user-guide.md",
        "<runtime>",
      ]),
    ).toEqual([
      "node_modules/@preact/signals",
      "node_modules/fflate",
      "node_modules/lean-qr",
      "node_modules/preact",
      "node_modules/trystero/node_modules/@noble/secp256k1",
    ]);
  });
});

describe("resolvePackageNotice (REQ-REL-020, REQ-REL-022, REQ-REL-023)", () => {
  it("reads LICENSE, LICENSE.md and COPYING files", () => {
    const root = fixtureRoot({
      "node_modules/a/package.json": pkgJson("a", "1.0.0"),
      "node_modules/a/LICENSE": "A licence\r\n",
      "node_modules/b/package.json": pkgJson("b", "2.0.0", "BSD-3-Clause"),
      "node_modules/b/LICENSE.md": "B licence",
      "node_modules/@s/c/package.json": pkgJson("@s/c", "3.0.0", "LGPL-2.1+"),
      "node_modules/@s/c/COPYING": "C licence",
    });
    const a = resolvePackageNotice(root, "node_modules/a");
    expect(a).toMatchObject({ name: "a", version: "1.0.0", license: "MIT", repository: "https://example.org/a" });
    expect(a.texts).toEqual(["A licence"]);
    expect(resolvePackageNotice(root, "node_modules/b").texts).toEqual(["B licence"]);
    expect(resolvePackageNotice(root, "node_modules/@s/c")).toMatchObject({ name: "@s/c", license: "LGPL-2.1-or-later", texts: ["C licence"] });
  });

  it("uses a matching override from vendor/licenses when the package has no licence file", () => {
    const root = fixtureRoot({
      "node_modules/nolic/package.json": pkgJson("nolic", "1.2.3"),
      "vendor/licenses/nolic.txt": "Package: nolic@1.2.3\nLicense: MIT AND BSD-3-Clause\nSource: https://example.org\n---\nOverride text\n",
    });
    const entry = resolvePackageNotice(root, "node_modules/nolic");
    expect(entry.texts).toEqual(["Override text"]);
    expect(entry.license).toBe("MIT AND BSD-3-Clause");
  });

  it("fails and names the package when there is neither a licence file nor an override", () => {
    const root = fixtureRoot({ "node_modules/nolic/package.json": pkgJson("nolic", "1.2.3") });
    expect(() => resolvePackageNotice(root, "node_modules/nolic")).toThrow(/nolic@1\.2\.3/);
  });

  it("fails on a stale override (another version)", () => {
    const root = fixtureRoot({
      "node_modules/nolic/package.json": pkgJson("nolic", "1.2.4"),
      "vendor/licenses/nolic.txt": "Package: nolic@1.2.3\nLicense: MIT\n---\nOverride text\n",
    });
    expect(() => resolvePackageNotice(root, "node_modules/nolic")).toThrow(/override for nolic is stale/);
  });

  it("keys overrides by name@version, and names both versions when only one has an override", () => {
    const root = fixtureRoot({
      "node_modules/nolic/package.json": pkgJson("nolic", "1.0.0"),
      "node_modules/other/node_modules/nolic/package.json": pkgJson("nolic", "2.0.0"),
      "vendor/licenses/nolic.txt": "Package: nolic@1.0.0\nLicense: MIT\n---\nText for 1\n",
      "vendor/licenses/nolic-2.txt": "Package: nolic@2.0.0\nLicense: ISC\n---\nText for 2\n",
    });
    expect(resolvePackageNotice(root, "node_modules/nolic").texts).toEqual(["Text for 1"]);
    const second = resolvePackageNotice(root, "node_modules/other/node_modules/nolic");
    expect(second).toMatchObject({ version: "2.0.0", license: "ISC", texts: ["Text for 2"] });

    writeFileSync(join(root, "vendor/licenses/nolic-2.txt"), "Package: nolic@3.0.0\nLicense: ISC\n---\nText\n");
    expect(() => resolvePackageNotice(root, "node_modules/other/node_modules/nolic")).toThrow(
      /override for nolic is stale.*nolic@1\.0\.0, nolic@3\.0\.0.*nolic@2\.0\.0.*one override per bundled version/s,
    );
  });

  it("fails on two overrides for the same name@version", () => {
    const root = fixtureRoot({
      "node_modules/nolic/package.json": pkgJson("nolic", "1.0.0"),
      "vendor/licenses/a.txt": "Package: nolic@1.0.0\nLicense: MIT\n---\nA\n",
      "vendor/licenses/b.txt": "Package: nolic@1.0.0\nLicense: MIT\n---\nB\n",
    });
    expect(() => resolvePackageNotice(root, "node_modules/nolic")).toThrow(/Two overrides for nolic@1\.0\.0/);
  });

  it("attaches embedded components from a JSON override, and fails when it is stale", () => {
    const embedded = (version: string) =>
      JSON.stringify({
        package: `host@${version}`,
        file: "dist/host.js",
        components: [{ name: "inner", license: "MIT", repository: "https://example.org/inner", source: "https://example.org/inner/LICENSE", text: "Inner text\n" }],
      });
    const root = fixtureRoot({
      "node_modules/host/package.json": pkgJson("host", "5.0.0"),
      "node_modules/host/LICENSE.md": "Host licence",
      "vendor/licenses/host-embedded.json": embedded("5.0.0"),
    });
    const entry = resolvePackageNotice(root, "node_modules/host");
    expect(entry.embedded).toHaveLength(1);
    expect(entry.embedded![0]).toMatchObject({ name: "inner", license: "MIT", texts: ["Inner text"] });
    writeFileSync(join(root, "vendor/licenses/host-embedded.json"), embedded("4.0.0"));
    expect(() => resolvePackageNotice(root, "node_modules/host")).toThrow(/override for host is stale/);
  });
});

describe("renderNotices (REQ-REL-025)", () => {
  const entries: NoticeEntry[] = [
    { name: "zeta", version: "1.0.0", license: "MIT", repository: "https://z", texts: ["Z text"] },
    { name: "alpha", version: "2.0.0", license: "MIT", texts: ["A2\r\ntext"] },
    { name: "alpha", version: "10.0.0", license: "MIT", texts: ["A10"], files: ["x.wasm"], note: "Replaceable." },
    {
      name: "host",
      version: "1.0.0",
      license: "MIT",
      texts: ["H"],
      embedded: [{ name: "inner", version: "", license: "BSD-3-Clause", texts: ["I1\n\nI2"] }],
    },
  ];
  const text = renderNotices({ version: "9.9.9" }, entries);

  it("starts with a header and QRShare's own licence", () => {
    expect(text.startsWith("QRShare 9.9.9 — third-party notices\n")).toBe(true);
    expect(text).toContain("BSD-3-Clause");
  });

  it("sorts by name, then version, uses LF only and has no timestamp", () => {
    const order = [...text.matchAll(/^=== (\S+) (\S+) — /gm)].map((m) => `${m[1]}@${m[2]}`);
    expect(order).toEqual(["alpha@2.0.0", "alpha@10.0.0", "host@1.0.0", "zeta@1.0.0"]);
    expect(text).not.toContain("\r");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(text.endsWith("\n")).toBe(true);
    expect(renderNotices({ version: "9.9.9" }, [...entries].reverse())).toBe(text);
  });

  it("renders files, notes and embedded components as indented sub-blocks", () => {
    expect(text).toContain("Files: x.wasm");
    expect(text).toContain("Replaceable.");
    expect(text).toContain("  --- Embedded in host: inner — BSD-3-Clause");
    expect(text).toContain("  I1\n\n  I2");
  });
});

describe("checkWasmAttribution (REQ-REL-024)", () => {
  const entries: NoticeEntry[] = [{ name: "z", version: "1", license: "LGPL-2.1+", texts: ["t"], files: ["zbar.wasm"] }];

  it("accepts attributed WebAssembly files", () => {
    expect(() => checkWasmAttribution(["zbar.wasm"], entries)).not.toThrow();
  });

  it("fails on an unattributed WebAssembly file and names it", () => {
    expect(() => checkWasmAttribution(["zbar.wasm", "optimized.wasm"], entries)).toThrow(/optimized\.wasm/);
  });
});

describe("notices of the real build (REQ-REL-020, REQ-REL-021, REQ-REL-023, REQ-REL-024, REQ-REL-026, REQ-REL-027)", () => {
  let entries: NoticeEntry[] = [];
  let dist = "";

  beforeAll(async () => {
    const inputs = await metafileInputs();
    entries = collectNotices({ root: ROOT, inputs, copied: COPIED_COMPONENTS, wasmAssets: WASM_ASSETS });
    dist = await builtDist();
  }, 120_000);

  it("gives every bundled package an entry with a licence text", () => {
    expect(entries.length).toBeGreaterThan(10);
    for (const entry of entries) {
      expect(entry.license).not.toBe("");
      expect(entry.texts.length).toBeGreaterThan(0);
      for (const text of entry.texts) expect(text.trim().length).toBeGreaterThan(100);
    }
  });

  it("bundles every runtime dependency and the known transitive packages", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    // Runtime dependencies intentionally not bundled (none today).
    const notBundled: string[] = [];
    const expected = [
      ...Object.keys(pkg.dependencies).filter((d) => !notBundled.includes(d)),
      "@noble/secp256k1",
      "@preact/signals-core",
      "lib0",
      "mqtt",
      "seedrandom",
    ];
    const names = new Set(entries.map((e) => e.name));
    expect(expected.filter((name) => !names.has(name))).toEqual([]);
  });

  it("lists the libcimbar runtime (MPL-2.0) with its third-party notices", () => {
    const cimbar = entries.find((e) => e.name === "libcimbar");
    expect(cimbar).toMatchObject({ version: "v0.6.7c", license: "MPL-2.0" });
    expect(cimbar!.texts[0]).toContain("Mozilla Public License Version 2.0");
    expect(cimbar!.files).toContain("cimbar/cimbar_js.2026-07-13T0523.wasm");
    expect(cimbar!.embedded?.[0].texts[0]).toContain("libcorrect");
  });

  it("lists zbar.wasm under LGPL with its replaceability note and source URL", () => {
    const zbar = entries.find((e) => e.name === "@undecaf/zbar-wasm");
    expect(zbar?.license).toMatch(/LGPL-2\.1/);
    expect(zbar!.files).toEqual(["zbar.wasm"]);
    expect(zbar!.note).toContain("replaced");
    expect(zbar!.note).toContain(`https://github.com/undecaf/zbar-wasm/tree/${zbar!.version}`);
    expect(zbar!.texts[0]).toContain("GNU LESSER GENERAL PUBLIC LICENSE");
  });

  it("lists the components embedded in mqtt's prebuilt bundle", () => {
    const mqtt = entries.find((e) => e.name === "mqtt");
    const embedded = mqtt!.embedded!.map((e) => `${e.name}:${e.license}`);
    for (const expected of [
      "ieee754:BSD-3-Clause",
      "regenerator-runtime:MIT",
      "safe-buffer:MIT",
      "inherits:ISC",
      "lru-cache:ISC",
      "@jspm/core:Apache-2.0 AND MIT",
      "function-bind:MIT",
      "qs:BSD-3-Clause",
      "worker-timers-worker:MIT",
    ]) {
      expect(embedded).toContain(expected);
    }
    for (const e of mqtt!.embedded!) expect(e.texts[0].length).toBeGreaterThan(300);
  });

  it("covers every package whose modules are in mqtt's prebuilt bundle (REQ-REL-023)", () => {
    // dist/mqtt.js is the unminified twin of the dist/mqtt.esm.js that QRShare bundles;
    // esbuild names each module's source path in a comment or a module key.
    const source = readFileSync(join(ROOT, "node_modules/mqtt/dist/mqtt.js"), "utf8");
    const found = new Set(
      [...source.matchAll(/(?:\/\/ |")(?:\.\.\/)*node_modules\/((?:@[^/\s"]+\/)?[^/\s"]+)\//g)].map((m) => m[1]),
    );
    const override = JSON.parse(readFileSync(join(ROOT, "vendor/licenses/mqtt-embedded.json"), "utf8")) as {
      package: string;
      components: { name: string }[];
    };
    const installed = JSON.parse(readFileSync(join(ROOT, "node_modules/mqtt/package.json"), "utf8")) as { version: string };
    expect(override.package).toBe(`mqtt@${installed.version}`);
    expect(found.size).toBeGreaterThan(15);
    const listed = new Set(override.components.map((c) => c.name));
    expect([...found].sort().filter((name) => !listed.has(name))).toEqual([]);
  });

  it("uses the overrides for wirehair-wasm and seedrandom", () => {
    expect(entries.find((e) => e.name === "wirehair-wasm")!.texts[0]).toContain("Christopher A. Taylor");
    expect(entries.find((e) => e.name === "seedrandom")!.texts[0]).toContain("David Bau");
  });

  it("writes THIRD-PARTY-NOTICES and LICENSE into dist/ and attributes every WebAssembly file", async () => {
    const notices = readFileSync(join(dist, "THIRD-PARTY-NOTICES"), "utf8");
    expect(notices.startsWith("QRShare ")).toBe(true);
    expect(notices).not.toContain("\r");
    expect(readFileSync(join(dist, "LICENSE"), "utf8")).toBe(readFileSync(join(ROOT, "LICENSE"), "utf8"));
    const wasm = [...new Bun.Glob("**/*.wasm").scanSync(dist)].sort();
    expect(wasm).toEqual(["cimbar/cimbar_js.2026-07-13T0523.wasm", "zbar.wasm"]);
    for (const file of wasm) expect(notices).toContain(file);
  });
});
