/**
 * Pure configuration shared by scripts/build.ts and the release tests: entry points,
 * the build date, the output directory, and the files copied into dist/ without
 * bundling together with their attribution (REQ-REL-015, REQ-REL-021, REQ-REL-024).
 */
import { homedir } from "os";
import { isAbsolute, join, relative, resolve } from "path";

/** JS entry points of the three bundles that end up in dist/. */
export const JS_ENTRY_POINTS = {
  main: ["src/main.tsx"],
  workers: ["src/workers/encode-worker.ts", "src/workers/decode-worker.ts"],
  sw: ["src/sw.ts"],
} as const;

/**
 * Build date as an ISO string: `SOURCE_DATE_EPOCH` (seconds, reproducible-builds.org)
 * when set, otherwise `now`.
 */
export function resolveBuildDate(env: Record<string, string | undefined>, now: Date): string {
  const epoch = env.SOURCE_DATE_EPOCH;
  if (epoch === undefined || epoch === "") return now.toISOString();
  if (!/^\d+$/.test(epoch)) throw new Error(`SOURCE_DATE_EPOCH must be a whole number of seconds, got "${epoch}"`);
  return new Date(Number(epoch) * 1000).toISOString();
}

/** True when `dir` is `parent` itself or below it (both absolute and normalised). */
function within(dir: string, parent: string): boolean {
  const rel = relative(parent, dir);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Output directory: `--outdir <dir>` / `--outdir=<dir>`, else `QRSHARE_DIST`, else
 * `<root>/dist`; relative paths are taken from the repository root. The build deletes
 * this directory first, so it refuses `/`, the home directory, the repository and any
 * of their ancestors, and, inside the repository, anything but `dist/` or
 * `dist-<name>/` (both ignored by git).
 */
export function resolveOutDir(
  root: string,
  env: Record<string, string | undefined>,
  argv: readonly string[],
  home: string = homedir(),
): string {
  let dir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    let value: string | undefined;
    if (argv[i] === "--outdir") value = argv[++i];
    else if (argv[i].startsWith("--outdir=")) value = argv[i].slice("--outdir=".length);
    else continue;
    if (!value || value.startsWith("--")) throw new Error("--outdir needs a directory");
    dir = value;
  }
  dir ??= env.QRSHARE_DIST || undefined;
  const repo = resolve(root);
  const out = dir ? resolve(repo, dir) : join(repo, "dist");
  const refuse = (why: string) => new Error(`Refusing to build into ${out}: ${why}`);
  for (const guarded of [repo, resolve(home), resolve("/")]) {
    if (within(guarded, out)) throw refuse(`it is ${guarded === out ? "" : "an ancestor of "}${guarded}`);
  }
  if (within(out, repo) && !/^dist(-[A-Za-z0-9._]+)?$/.test(relative(repo, out))) {
    throw refuse("inside the repository, only dist/ or dist-<name>/ may be used");
  }
  return out;
}

/** A WebAssembly file copied from an npm package into dist/ (replaces the former `**\/*.wasm` glob). */
export interface WasmAsset {
  /** npm package name. */
  pkg: string;
  /** Path inside the package. */
  file: string;
  /** Path inside dist/. */
  dest: string;
  /** Licence note for THIRD-PARTY-NOTICES, given the installed version. */
  note: (version: string) => string;
}

export const WASM_ASSETS: readonly WasmAsset[] = [
  {
    pkg: "@undecaf/zbar-wasm",
    file: "dist/zbar.wasm",
    dest: "zbar.wasm",
    note: (version) =>
      "zbar.wasm is a WebAssembly build of the ZBar library (LGPL-2.1-or-later), shipped as a " +
      "separate file that can be replaced by a compatible build. Corresponding source: " +
      `https://github.com/undecaf/zbar-wasm/tree/${version} (and the ZBar sources it references).`,
  },
];

/** A component copied verbatim into dist/ (not bundled), listed in THIRD-PARTY-NOTICES. */
export interface CopiedComponent {
  name: string;
  version: string;
  license: string;
  repository: string;
  /** Licence text, relative to the repository root. */
  licenseFile: string;
  /** Override in vendor/licenses/ with the notices of the code it embeds ("Component: name@version"). */
  thirdPartyOverride?: string;
  /** Paths inside dist/ that the component covers. */
  files: string[];
  note: string;
}

const CIMBAR_BUILD = "2026-07-13T0523";

export const COPIED_COMPONENTS: readonly CopiedComponent[] = [
  {
    name: "libcimbar",
    version: "v0.6.7c",
    license: "MPL-2.0",
    repository: "https://github.com/sz3/libcimbar",
    licenseFile: "vendor/libcimbar/LICENSE",
    thirdPartyOverride: "vendor/licenses/libcimbar-third-party.txt",
    files: [
      `cimbar/cimbar_js.${CIMBAR_BUILD}.js`,
      `cimbar/cimbar_js.${CIMBAR_BUILD}.wasm`,
      `cimbar/send.${CIMBAR_BUILD}.js`,
    ],
    note:
      "Unmodified upstream release artifacts (cimbar.wasm.tar.gz) of libcimbar v0.6.7c. " +
      "Source: https://github.com/sz3/libcimbar/tree/v0.6.7c. " +
      "The cimbar-send-worker.js and cimbar-receive-worker.js files next to them are QRShare's own code (BSD-3-Clause).",
  },
];
