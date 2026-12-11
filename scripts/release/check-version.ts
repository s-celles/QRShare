#!/usr/bin/env bun
/**
 * Release gate (REQ-REL-002, REQ-REL-003): the pushed tag `vX.Y.Z` must match the
 * version in package.json and APP_VERSION in src/version.ts, and CHANGELOG.md must
 * have a dated `## [X.Y.Z] - YYYY-MM-DD` heading.
 *
 * Usage: bun run scripts/release/check-version.ts vX.Y.Z
 */
import { readFileSync } from "fs";
import { join } from "path";

export interface VersionInputs {
  tag: string;
  packageVersion: string;
  appVersion: string;
  changelog: string;
}

export type VersionCheck = { ok: true; version: string } | { ok: false; errors: string[] };

/** Release tags are plain `vX.Y.Z`; pre-release tags are not published. */
const TAG = /^v(\d+\.\d+\.\d+)$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function checkReleaseVersion(i: VersionInputs): VersionCheck {
  const match = TAG.exec(i.tag);
  if (!match) return { ok: false, errors: [`Tag "${i.tag}" is not of the form vX.Y.Z`] };
  const version = match[1];
  const errors: string[] = [];
  if (i.packageVersion !== version) {
    errors.push(`package.json version ${i.packageVersion} does not match tag ${i.tag}`);
  }
  if (i.appVersion !== version) {
    errors.push(`APP_VERSION ${i.appVersion} in src/version.ts does not match tag ${i.tag}`);
  }
  const heading = new RegExp(`^## \\[${escapeRegExp(version)}\\] - \\d{4}-\\d{2}-\\d{2}\\s*$`, "m");
  if (!heading.test(i.changelog)) {
    errors.push(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" heading`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, version };
}

/** Reads `export const APP_VERSION = "…"` from the source of src/version.ts. */
export function readAppVersion(versionTs: string): string | null {
  const match = /export const APP_VERSION\s*=\s*["']([^"']+)["']/.exec(versionTs);
  return match ? match[1] : null;
}

if (import.meta.main) {
  const tag = process.argv[2] ?? "";
  const root = join(import.meta.dir, "../..");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
  const result = checkReleaseVersion({
    tag,
    packageVersion: pkg.version,
    appVersion: readAppVersion(readFileSync(join(root, "src/version.ts"), "utf8")) ?? "(missing)",
    changelog: readFileSync(join(root, "CHANGELOG.md"), "utf8"),
  });
  if (!result.ok) {
    for (const error of result.errors) console.error(`error: ${error}`);
    process.exit(1);
  }
  console.log(`Release version ${result.version} checked`);
}
