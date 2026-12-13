import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const ROOT = join(import.meta.dir, "../..");
const release = readFileSync(join(ROOT, ".github/workflows/release.yml"), "utf8");
const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
  packageManager?: string;
};

/** `run:` commands of the workflow, in order (single-line and block forms). */
function runs(yaml: string): string[] {
  return [...yaml.matchAll(/^\s+run: (\|\n(?:\s{10,}.*\n?)+|.*)$/gm)].map((m) => m[1].trim());
}

describe("release workflow (REQ-REL-001..007)", () => {
  it("runs on vX.Y.Z tags only, with contents: write and nothing else", () => {
    expect(release).toContain('tags: ["v[0-9]+.[0-9]+.[0-9]+"]');
    const permissions = /^permissions:\n((?:[ \t]+.*\n)+)/m.exec(release)![1].trim();
    expect(permissions).toBe("contents: write");
    expect(release).not.toMatch(/pages|deploy-pages|id-token/);
  });

  it("installs with the frozen lockfile and a pinned Bun, then checks, type-checks, tests and builds", () => {
    const steps = runs(release);
    const index = (pattern: RegExp) => steps.findIndex((s) => pattern.test(s));
    expect(release).toContain("bun-version-file: package.json");
    expect(pkg.packageManager).toMatch(/^bun@\d+\.\d+\.\d+$/);
    const order = [
      /bun install --frozen-lockfile/,
      /check-version\.ts "\$GITHUB_REF_NAME"/,
      /bun run typecheck/,
      /bun test/,
      /SOURCE_DATE_EPOCH/,
      /bun run build/,
      /bun run csp-smoke/,
      /archive\.ts/,
      /changelog-section\.ts/,
      /gh release/,
    ].map(index);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("publishes only in the last step, creating or updating the release with the three assets", () => {
    const steps = runs(release);
    expect(steps.filter((s) => s.includes("gh release")).length).toBe(1);
    const last = steps[steps.length - 1];
    expect(last).toContain("gh release upload \"$TAG\" $files --clobber");
    expect(last).toContain("gh release create \"$TAG\" $files --verify-tag");
    expect(last).toContain("--notes-file out/NOTES.md");
    expect(last).toContain('out/qrshare-dist-$v.zip out/qrshare-dist-$v.tar.gz out/SHA256SUMS');
  });

  it("checks out without persisting the token in the git config", () => {
    expect(release).toMatch(/- uses: actions\/checkout@v\d+\n\s+with:\n(?:\s+#.*\n)*\s+persist-credentials: false/);
  });

  it("builds CI with the same pinned Bun as releases", () => {
    expect(ci).toContain("bun-version-file: package.json");
    expect(ci).not.toContain("bun-version: latest");
  });

  it("runs the CSP smoke test in CI after the build", () => {
    expect(pkg.scripts["csp-smoke"]).toBe("bun run scripts/release/csp-smoke.ts dist");
    expect(ci.indexOf("bun run csp-smoke")).toBeGreaterThan(ci.indexOf("bun run build"));
  });
});
