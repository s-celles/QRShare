/**
 * THIRD-PARTY-NOTICES generation (REQ-REL-020..025).
 *
 * The list of npm packages comes from the Bun build metafile (what is actually
 * bundled), not from package.json. Licence texts come from each package's
 * LICENSE / LICENCE / COPYING file, or from a tracked override in vendor/licenses/:
 *
 * - `<name>.txt`: a header ("Package: name@version", "License: SPDX", "Source: …"),
 *   a line holding only `---`, then the licence text. Used when a package ships no
 *   licence file (wirehair-wasm, seedrandom).
 * - `<name>-embedded.json`: `{ package: "name@version", components: [{ name, license,
 *   repository, source, text }] }`, for third-party code inside a prebuilt file of a
 *   package (mqtt's dist/mqtt.esm.js).
 * - a "Component: name@version" text file referenced by a copied component
 *   (libcimbar's statically linked libraries).
 *
 * An override written for another version than the installed one fails the build
 * ("override for X is stale"), so that a dependency bump forces a review.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import type { CopiedComponent, WasmAsset } from "./build-config";

export interface NoticeEntry {
  name: string;
  version: string;
  /** SPDX licence expression. */
  license: string;
  repository?: string;
  homepage?: string;
  /** One or more full licence texts. */
  texts: string[];
  /** For example the LGPL replaceability note and source URL. */
  note?: string;
  /** Paths inside dist/ that the entry covers (WebAssembly, cimbar/*). */
  files?: string[];
  /** Components embedded in a prebuilt bundle of this entry. */
  embedded?: NoticeEntry[];
}

const OVERRIDES_DIR = "vendor/licenses";
const LICENSE_FILE = /^(licen[cs]e|copying)([.-].*)?$/i;

/** Normalises CRLF to LF and trims surrounding blank space. */
function cleanText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").trimEnd();
}

/**
 * Package directories (relative, `node_modules/…`) found in metafile input paths,
 * keeping the **last** `node_modules/(@scope/)?name` segment, so nested copies are
 * told apart. Sorted and unique; non-package inputs are ignored.
 */
export function packagesFromMetafileInputs(inputs: readonly string[]): string[] {
  const dirs = new Set<string>();
  for (const input of inputs) {
    const path = input.replace(/\\/g, "/");
    const first = path.indexOf("node_modules/");
    if (first < 0) continue;
    const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path.slice(first));
    if (match) dirs.add(match[1]);
  }
  return [...dirs].sort();
}

function normaliseRepository(repository: unknown): string | undefined {
  const raw = typeof repository === "string" ? repository : (repository as { url?: string } | undefined)?.url;
  if (!raw) return undefined;
  let url = raw.trim().replace(/^git\+/, "").replace(/\.git$/, "");
  url = url.replace(/^git:\/\//, "https://").replace(/^ssh:\/\/git@/, "https://");
  if (/^github:/.test(url)) url = `https://github.com/${url.slice("github:".length)}`;
  else if (/^[\w.-]+\/[\w.-]+$/.test(url)) url = `https://github.com/${url}`;
  return url;
}

/** Turns the deprecated `LGPL-2.1+` form into the SPDX `LGPL-2.1-or-later`. */
function normaliseLicense(license: unknown): string {
  const text = typeof license === "string" ? license : (license as { type?: string } | undefined)?.type ?? "";
  return text.replace(/\b((?:L|A)?GPL-\d\.\d)\+/g, "$1-or-later");
}

interface TextOverride {
  path: string;
  kind: "Package" | "Component";
  name: string;
  version: string;
  license?: string;
  text: string;
}

interface EmbeddedOverride {
  path: string;
  name: string;
  version: string;
  components: NoticeEntry[];
}

/** Splits "name@version" (the name may be scoped). */
function splitKey(key: string, path: string): { name: string; version: string } {
  const at = key.lastIndexOf("@");
  if (at <= 0) throw new Error(`${path}: expected "name@version", got "${key}"`);
  return { name: key.slice(0, at), version: key.slice(at + 1) };
}

export function parseTextOverride(content: string, path: string): TextOverride {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const separator = lines.indexOf("---");
  if (separator < 0) throw new Error(`${path}: missing the "---" line between the header and the licence text`);
  const header = new Map<string, string>();
  for (const line of lines.slice(0, separator)) {
    const match = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (match && !header.has(match[1])) header.set(match[1], match[2].trim());
  }
  const kind = header.has("Package") ? "Package" : header.has("Component") ? "Component" : null;
  if (!kind) throw new Error(`${path}: the header needs a "Package:" or "Component:" line`);
  const { name, version } = splitKey(header.get(kind)!, path);
  const text = cleanText(lines.slice(separator + 1).join("\n"));
  if (!text) throw new Error(`${path}: empty licence text`);
  return { path, kind, name, version, license: header.get("License"), text };
}

function parseEmbeddedOverride(content: string, path: string): EmbeddedOverride {
  const json = JSON.parse(content) as {
    package: string;
    components: { name: string; version?: string; license: string; repository?: string; via?: string; text: string }[];
  };
  const { name, version } = splitKey(json.package, path);
  const components = json.components
    .map((c) => ({
      name: c.name,
      version: c.version ?? "",
      license: c.license,
      repository: c.repository,
      note: c.via ? `Inside the bundle through: ${c.via}.` : undefined,
      texts: [cleanText(c.text)],
    }))
    .sort(compareEntries);
  return { path, name, version, components };
}

/** Overrides by package name, one per `name@version`. */
interface Overrides {
  packages: Map<string, TextOverride[]>;
  components: Map<string, TextOverride[]>;
  embedded: Map<string, EmbeddedOverride[]>;
}

function addOverride<T extends { name: string; version: string; path: string }>(map: Map<string, T[]>, o: T): void {
  const list = map.get(o.name) ?? [];
  const twin = list.find((x) => x.version === o.version);
  if (twin) throw new Error(`Two overrides for ${o.name}@${o.version}: ${twin.path} and ${o.path}`);
  map.set(o.name, [...list, o]);
}

/** The override for exactly `name@version`; throws when overrides exist only for other versions. */
function pickOverride<T extends { name: string; version: string; path: string }>(
  map: Map<string, T[]>,
  kind: string,
  name: string,
  version: string,
): T | undefined {
  const list = map.get(name);
  if (!list) return undefined;
  const match = list.find((o) => o.version === version);
  if (match) return match;
  const known = list.map((o) => `${o.name}@${o.version}`).sort().join(", ");
  throw new Error(
    `${kind} override for ${name} is stale: overrides exist for ${known} (${list.map((o) => o.path).join(", ")}), ` +
      `but ${name}@${version} is bundled. Review the attribution and update the override; ` +
      "if two versions are bundled, add one override per bundled version.",
  );
}

function loadOverrides(root: string): Overrides {
  const overrides: Overrides = { packages: new Map(), components: new Map(), embedded: new Map() };
  const dir = join(root, OVERRIDES_DIR);
  if (existsSync(dir)) {
    for (const file of readdirSync(dir).sort()) {
      const path = `${OVERRIDES_DIR}/${file}`;
      const content = readFileSync(join(dir, file), "utf8");
      if (file.endsWith(".json")) {
        addOverride(overrides.embedded, parseEmbeddedOverride(content, path));
      } else if (file.endsWith(".txt")) {
        const o = parseTextOverride(content, path);
        addOverride(o.kind === "Package" ? overrides.packages : overrides.components, o);
      }
    }
  }
  return overrides;
}

function stale(kind: string, name: string, path: string, wanted: string, installed: string): Error {
  return new Error(
    `${kind} override for ${name} is stale: ${path} is for ${name}@${wanted}, but ${name}@${installed} is used. ` +
      "Review the attribution and update the override.",
  );
}

/**
 * Notice entry of the package installed at `pkgDir` (relative to `root`, for example
 * `node_modules/@scope/name`): package.json fields and licence file, else a
 * `vendor/licenses/` override; throws when there is neither, or when an override is
 * stale.
 */
export function resolvePackageNotice(root: string, pkgDir: string): NoticeEntry {
  const dir = join(root, pkgDir);
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, unknown>;
  const name = String(pkg.name);
  const version = String(pkg.version);
  const overrides = loadOverrides(root);
  const entry: NoticeEntry = {
    name,
    version,
    license: normaliseLicense(pkg.license),
    repository: normaliseRepository(pkg.repository),
    homepage: typeof pkg.homepage === "string" ? pkg.homepage : undefined,
    texts: [],
  };

  const override = pickOverride(overrides.packages, "Licence", name, version);
  if (override) {
    entry.texts = [override.text];
    if (override.license) entry.license = override.license;
  } else {
    const files = readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort();
    entry.texts = files.map((f) => cleanText(readFileSync(join(dir, f), "utf8"))).filter(Boolean);
  }
  if (entry.texts.length === 0) {
    throw new Error(
      `No licence text for ${name}@${version} (${pkgDir}): the package has no LICENSE/COPYING file. ` +
        `Add an override in ${OVERRIDES_DIR}/${name.replace(/^@/, "").replace(/\//g, "-")}.txt`,
    );
  }
  if (!entry.license) throw new Error(`No licence declared in the package.json of ${name}@${version}`);

  const embedded = pickOverride(overrides.embedded, "Embedded-components", name, version);
  if (embedded) {
    entry.embedded = embedded.components;
  }
  return entry;
}

function copiedComponentNotice(root: string, component: CopiedComponent): NoticeEntry {
  const entry: NoticeEntry = {
    name: component.name,
    version: component.version,
    license: component.license,
    repository: component.repository,
    texts: [cleanText(readFileSync(join(root, component.licenseFile), "utf8"))],
    files: [...component.files],
    note: component.note,
  };
  if (component.thirdPartyOverride) {
    const override = parseTextOverride(readFileSync(join(root, component.thirdPartyOverride), "utf8"), component.thirdPartyOverride);
    if (override.name !== component.name || override.version !== component.version) {
      throw stale("Third-party", component.name, override.path, override.version, component.version);
    }
    entry.embedded = [
      {
        name: "third-party code",
        version: "",
        license: override.license ?? "see text",
        texts: [override.text],
      },
    ];
  }
  return entry;
}

function compareEntries(a: NoticeEntry, b: NoticeEntry): number {
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  const va = a.version.split(/[.-]/);
  const vb = b.version.split(/[.-]/);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const x = va[i] ?? "";
    const y = vb[i] ?? "";
    if (x === y) continue;
    const nx = Number(x);
    const ny = Number(y);
    if (x !== "" && y !== "" && !Number.isNaN(nx) && !Number.isNaN(ny)) return nx - ny;
    return x < y ? -1 : 1;
  }
  return 0;
}

export interface CollectOptions {
  root: string;
  /** Metafile input paths of every JS bundle. */
  inputs: readonly string[];
  copied: readonly CopiedComponent[];
  wasmAssets: readonly WasmAsset[];
}

/** Every notice entry of a build: bundled packages, copied components and WebAssembly assets. */
export function collectNotices(opts: CollectOptions): NoticeEntry[] {
  const entries = packagesFromMetafileInputs(opts.inputs).map((dir) => resolvePackageNotice(opts.root, dir));
  for (const asset of opts.wasmAssets) {
    let entry = entries.find((e) => e.name === asset.pkg);
    if (!entry) {
      entry = resolvePackageNotice(opts.root, `node_modules/${asset.pkg}`);
      entries.push(entry);
    }
    entry.files = [...(entry.files ?? []), asset.dest];
    entry.note = [entry.note, asset.note(entry.version)].filter(Boolean).join(" ");
  }
  for (const component of opts.copied) entries.push(copiedComponentNotice(opts.root, component));
  return entries.sort(compareEntries);
}

/** Throws unless every WebAssembly file of dist/ is covered by an entry (REQ-REL-024). */
export function checkWasmAttribution(wasmFiles: readonly string[], entries: readonly NoticeEntry[]): void {
  const covered = new Set(entries.flatMap((e) => e.files ?? []));
  const missing = wasmFiles.filter((f) => !covered.has(f));
  if (missing.length) {
    throw new Error(`WebAssembly files in dist/ without a THIRD-PARTY-NOTICES entry: ${missing.join(", ")}`);
  }
}

function indent(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((line) => (line ? prefix + line : line))
    .join("\n");
}

function renderEntry(entry: NoticeEntry, host?: string): string {
  const prefix = host ? "  " : "";
  const title = [entry.name, entry.version].filter(Boolean).join(" ");
  const head = host ? `--- Embedded in ${host}: ${title} — ${entry.license}` : `=== ${title} — ${entry.license}`;
  const lines = [head];
  if (entry.repository) lines.push(entry.repository);
  if (entry.files?.length) lines.push(`Files: ${entry.files.join(", ")}`);
  if (entry.note) lines.push(entry.note);
  const body = entry.texts.map(cleanText).join("\n\n---\n\n");
  let out = `${indent(lines.join("\n"), prefix)}\n\n${indent(body, prefix)}\n`;
  for (const inner of entry.embedded ?? []) out += `\n${renderEntry(inner, entry.name)}`;
  return out;
}

/** THIRD-PARTY-NOTICES text: sorted by name then version, LF line endings, no timestamp. */
export function renderNotices(qrshare: { version: string }, entries: readonly NoticeEntry[]): string {
  const header =
    `QRShare ${qrshare.version} — third-party notices\n\n` +
    "QRShare itself is distributed under the BSD-3-Clause licence (see LICENSE).\n" +
    "This file lists the third-party components included in this build, with their\n" +
    "licences: the npm packages bundled into the scripts, and the files copied as-is.\n";
  const blocks = [...entries].sort(compareEntries).map((e) => renderEntry(e));
  return `${header}\n${blocks.join("\n")}`.replace(/\r/g, "");
}

export interface WriteOptions extends CollectOptions {
  /** Output directory (dist/). */
  dist: string;
  version: string;
}

/** Collects, checks and writes `<dist>/THIRD-PARTY-NOTICES`. */
export function writeThirdPartyNotices(opts: WriteOptions): { entries: NoticeEntry[]; path: string } {
  const entries = collectNotices(opts);
  const wasm = [...new Bun.Glob("**/*.wasm").scanSync(opts.dist)].map((p) => p.replace(/\\/g, "/")).sort();
  checkWasmAttribution(wasm, entries);
  const path = join(opts.dist, "THIRD-PARTY-NOTICES");
  writeFileSync(path, renderNotices({ version: opts.version }, entries));
  return { entries, path };
}
