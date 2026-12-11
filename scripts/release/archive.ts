#!/usr/bin/env bun
/**
 * Release archives for integrators (REQ-REL-010..016).
 *
 * Writes `qrshare-dist-X.Y.Z.zip`, `qrshare-dist-X.Y.Z.tar.gz` and `SHA256SUMS` into
 * the output directory. Both archives hold one top-level directory `qrshare-X.Y.Z/`
 * with the files of dist/ (no qrshare.html, no source map) plus BUILD-INFO.json.
 * They are reproducible: sorted entries, mtime = SOURCE_DATE_EPOCH, owner 0, modes
 * 0644/0755, gzip without name or timestamp.
 *
 * The zip is written in-process with fflate; the tar.gz uses GNU tar and gzip.
 *
 * Usage: SOURCE_DATE_EPOCH=… bun run scripts/release/archive.ts X.Y.Z dist out
 */
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { zipSync, type Zippable } from "fflate";

/** 1980-01-01T00:00:00Z, the earliest date a zip entry can hold. */
const ZIP_EPOCH_MIN = 315532800;

/** Files of dist/ that never go into an archive. */
function excluded(path: string): boolean {
  return path === "qrshare.html" || path.endsWith(".map") || /(^|\/)meta(file)?\.json$/.test(path);
}

/** Every file under `dist`, as POSIX paths relative to it, sorted by code unit; exclusions removed. */
export function listDistFiles(dist: string): string[] {
  const files: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(path).isDirectory()) walk(path, rel);
      else if (!excluded(rel)) files.push(rel);
    }
  };
  walk(dist, "");
  return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Zip entries store a DOS date in local time: returns a Date whose local fields are
 * the UTC fields of `epoch` (seconds), so the bytes do not depend on the time zone.
 */
export function zipDate(epoch: number): Date {
  const utc = new Date(Math.max(epoch, ZIP_EPOCH_MIN) * 1000);
  return new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    utc.getUTCHours(),
    utc.getUTCMinutes(),
    utc.getUTCSeconds(),
  );
}

/**
 * Deterministic zip: entries in sorted order under `prefix`, the instant `mtime` stored
 * as its UTC fields (whatever the local time zone), Unix mode 0644, level 9.
 */
export function buildZip(prefix: string, files: Map<string, Uint8Array>, mtime: Date): Uint8Array {
  const zippable: Zippable = {};
  const local = zipDate(Math.floor(mtime.getTime() / 1000));
  const paths = [...files.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const path of paths) {
    zippable[prefix + path] = [files.get(path)!, { level: 9, mtime: local, os: 3, attrs: (0o100644 << 16) >>> 0 }];
  }
  return zipSync(zippable);
}

function sha256Hex(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

/** One line of a GNU `sha256sum` file: 64 lowercase hex digits, two spaces, the name. */
export function sha256sumsLine(file: string, bytes: Uint8Array): string {
  return `${sha256Hex(bytes)}  ${file}\n`;
}

export interface BuildInfoInput {
  version: string;
  commit: string;
  epoch: number;
  bunVersion: string;
}

/** BUILD-INFO.json content: sorted keys, LF, final newline. */
export function buildInfo(i: BuildInfoInput): string {
  const info = {
    buildDate: new Date(i.epoch * 1000).toISOString(),
    bunVersion: i.bunVersion,
    commit: i.commit,
    version: i.version,
  };
  return `${JSON.stringify(info, null, 2)}\n`;
}

export interface ArchiveOptions {
  /** Modification time of every entry (seconds); default SOURCE_DATE_EPOCH, else 1980-01-01. */
  epoch?: number;
  /** Full commit SHA for BUILD-INFO.json; default `git rev-parse HEAD`. */
  commit?: string;
  bunVersion?: string;
}

function run(cmd: string[], cwd?: string): string {
  const result = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed: ${result.stderr.toString()}`);
  return result.stdout.toString();
}

function defaultEpoch(): number {
  const env = process.env.SOURCE_DATE_EPOCH;
  if (env && /^\d+$/.test(env)) return Number(env);
  return ZIP_EPOCH_MIN;
}

/** Sets 0755 on directories and 0644 on files below `dir` (and on `dir` itself). */
function normaliseModes(dir: string): void {
  chmodSync(dir, 0o755);
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) normaliseModes(path);
    else chmodSync(path, 0o644);
  }
}

/** Writes the two archives and SHA256SUMS into `out`; returns their paths. */
export async function createReleaseArchives(
  version: string,
  dist: string,
  out: string,
  opts: ArchiveOptions = {},
): Promise<{ zip: string; tarGz: string; sums: string }> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version "${version}" is not X.Y.Z`);
  const epoch = opts.epoch ?? defaultEpoch();
  const commit = opts.commit ?? run(["git", "rev-parse", "HEAD"], dist).trim();
  const top = `qrshare-${version}`;
  mkdirSync(out, { recursive: true });

  // Staging copy: qrshare-X.Y.Z/ with the files of dist/ (minus exclusions) and BUILD-INFO.json.
  const staging = mkdtempSync(join(tmpdir(), "qrshare-release-"));
  try {
    const stage = join(staging, top);
    mkdirSync(stage);
    const files = new Map<string, Uint8Array>();
    for (const path of listDistFiles(dist)) {
      cpSync(join(dist, path), join(stage, path));
      files.set(path, new Uint8Array(readFileSync(join(dist, path))));
    }
    if (files.has("BUILD-INFO.json")) throw new Error("dist/ already contains BUILD-INFO.json");
    const info = buildInfo({ version, commit, epoch, bunVersion: opts.bunVersion ?? Bun.version });
    writeFileSync(join(stage, "BUILD-INFO.json"), info);
    files.set("BUILD-INFO.json", new TextEncoder().encode(info));
    normaliseModes(stage);

    const zipName = `qrshare-dist-${version}.zip`;
    const tarName = `qrshare-dist-${version}.tar.gz`;
    const zipBytes = buildZip(`${top}/`, files, new Date(epoch * 1000));
    writeFileSync(join(out, zipName), zipBytes);

    // GNU tar, the reproducible-builds.org recipe; gzip -n leaves out name and time.
    const tar = Bun.spawn(
      [
        "tar",
        "--sort=name",
        `--mtime=@${epoch}`,
        "--owner=0",
        "--group=0",
        "--numeric-owner",
        "--format=ustar",
        "-cf",
        "-",
        "-C",
        staging,
        top,
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const gzip = Bun.spawn(["gzip", "-9n"], { stdin: tar.stdout, stdout: "pipe", stderr: "pipe" });
    const [tarCode, gzipCode, tarGzBytes, tarErr] = await Promise.all([
      tar.exited,
      gzip.exited,
      new Response(gzip.stdout).bytes(),
      new Response(tar.stderr).text(),
    ]);
    if (tarCode !== 0 || gzipCode !== 0) throw new Error(`tar | gzip failed (${tarCode}/${gzipCode}): ${tarErr}`);
    writeFileSync(join(out, tarName), tarGzBytes);

    const sums = [
      [tarName, tarGzBytes],
      [zipName, zipBytes],
    ] as const;
    const lines = [...sums]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, bytes]) => sha256sumsLine(name, bytes))
      .join("");
    writeFileSync(join(out, "SHA256SUMS"), lines);
    return { zip: join(out, zipName), tarGz: join(out, tarName), sums: join(out, "SHA256SUMS") };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [version, dist = "dist", out = "out"] = process.argv.slice(2);
  if (!version) {
    console.error("Usage: bun run scripts/release/archive.ts X.Y.Z [dist] [out]");
    process.exit(1);
  }
  try {
    const result = await createReleaseArchives(version, resolve(dist), resolve(out));
    console.log(readFileSync(result.sums, "utf8").trimEnd());
  } catch (error) {
    console.error(`error: ${(error as Error).message}`);
    process.exit(1);
  }
}
