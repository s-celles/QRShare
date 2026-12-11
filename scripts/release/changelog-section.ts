#!/usr/bin/env bun
/**
 * Prints the `## [X.Y.Z]` section of CHANGELOG.md, used as the GitHub Release notes
 * (REQ-REL-005).
 *
 * Usage: bun run scripts/release/changelog-section.ts X.Y.Z > NOTES.md
 */
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Returns the text between the `## [version]` heading and the next `## [` heading
 * (or the end of the file), without surrounding blank lines; null if there is no
 * such heading.
 */
export function extractChangelogSection(changelog: string, version: string): string | null {
  const lines = changelog.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => line === `## [${version}]` || line.startsWith(`## [${version}] `));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## [")) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join("\n").trim();
  return body ? `${body}\n` : "";
}

if (import.meta.main) {
  const version = process.argv[2] ?? "";
  const changelog = readFileSync(join(import.meta.dir, "../../CHANGELOG.md"), "utf8");
  const section = extractChangelogSection(changelog, version);
  if (section === null) {
    console.error(`error: CHANGELOG.md has no section for ${version}`);
    process.exit(1);
  }
  process.stdout.write(section);
}
