import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { checkReleaseVersion, readAppVersion } from "../../scripts/release/check-version";
import { extractChangelogSection } from "../../scripts/release/changelog-section";
import { APP_VERSION } from "../../src/version";

const ROOT = join(import.meta.dir, "../..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- Something new

## [1.2.3] - 2027-01-02

### Added

- The feature

### Fixed

- The bug

## [1.2.2] - 2026-12-01

- Older
`;

describe("checkReleaseVersion (REQ-REL-002, REQ-REL-003)", () => {
  const base = { tag: "v1.2.3", packageVersion: "1.2.3", appVersion: "1.2.3", changelog: CHANGELOG };

  it("accepts a tag that matches both versions and a dated CHANGELOG heading", () => {
    expect(checkReleaseVersion(base)).toEqual({ ok: true, version: "1.2.3" });
  });

  it("rejects a package.json version that differs from the tag", () => {
    const r = checkReleaseVersion({ ...base, packageVersion: "1.2.4" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("package.json");
  });

  it("rejects an APP_VERSION that differs from the tag", () => {
    const r = checkReleaseVersion({ ...base, appVersion: "1.2.2" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("APP_VERSION");
  });

  it("reports every mismatch at once", () => {
    const r = checkReleaseVersion({ ...base, packageVersion: "9.9.9", appVersion: "8.8.8" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });

  it("rejects malformed and pre-release tags", () => {
    for (const tag of ["1.2.3", "v1.2", "v1.2.3-rc.1", "collab-v1.2.3", "v1.2.3 ", "vv1.2.3"]) {
      const r = checkReleaseVersion({ ...base, tag });
      expect(r.ok).toBe(false);
    }
  });

  it("rejects a CHANGELOG without a dated heading for the version", () => {
    const r = checkReleaseVersion({ ...base, changelog: CHANGELOG.replace("## [1.2.3] - 2027-01-02", "## [1.2.3]") });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("CHANGELOG");
    const r2 = checkReleaseVersion({ ...base, changelog: "# Changelog\n\n## [Unreleased]\n" });
    expect(r2.ok).toBe(false);
  });
});

describe("readAppVersion", () => {
  it("reads APP_VERSION from the real src/version.ts", () => {
    const source = readFileSync(join(ROOT, "src/version.ts"), "utf8");
    expect(readAppVersion(source)).toBe(APP_VERSION);
  });

  it("returns null when there is no APP_VERSION", () => {
    expect(readAppVersion("export const OTHER = '1';")).toBeNull();
  });
});

describe("version drift (REQ-REL-008)", () => {
  it("APP_VERSION equals package.json version", () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});

describe("extractChangelogSection (REQ-REL-005)", () => {
  it("returns the text between the version heading and the next one", () => {
    const section = extractChangelogSection(CHANGELOG, "1.2.3");
    expect(section).toBe("### Added\n\n- The feature\n\n### Fixed\n\n- The bug\n");
  });

  it("returns the last section up to the end of the file", () => {
    expect(extractChangelogSection(CHANGELOG, "1.2.2")).toBe("- Older\n");
  });

  it("returns null for an unknown version and does not match a prefix", () => {
    expect(extractChangelogSection(CHANGELOG, "9.9.9")).toBeNull();
    expect(extractChangelogSection(CHANGELOG, "1.2")).toBeNull();
  });

  it("extracts the real 0.6.0 section", () => {
    const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
    const section = extractChangelogSection(changelog, "0.6.0");
    expect(section).not.toBeNull();
    expect(section!.startsWith("### Added")).toBe(true);
    expect(section).not.toContain("## [0.5.0]");
    expect(section).toContain("Audio transfer (Experimental)");
  });
});
