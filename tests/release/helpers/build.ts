/**
 * Builds shared by the release tests. Each build runs at most once per `bun test`
 * process and goes to a temporary directory, never to the developer's dist/.
 */
import { mkdtempSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { JS_ENTRY_POINTS } from "../../../scripts/release/build-config";

export const ROOT = join(import.meta.dir, "../../..");
/** Fixed build date for the test builds (2026-12-01T00:00:00Z). */
export const TEST_EPOCH = "1796083200";

let dist: Promise<string> | null = null;

/** Runs `scripts/build.ts --outdir <tmp>` and resolves to the output directory. */
export function builtDist(): Promise<string> {
  dist ??= (async () => {
    const out = join(mkdtempSync(join(tmpdir(), "qrshare-dist-")), "dist");
    const proc = Bun.spawn(["bun", "run", join(ROOT, "scripts/build.ts"), "--outdir", out], {
      cwd: ROOT,
      env: { ...process.env, SOURCE_DATE_EPOCH: TEST_EPOCH },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
    if (code !== 0) throw new Error(`build failed (${code}):\n${stderr}`);
    return out;
  })();
  return dist;
}

let inputs: Promise<string[]> | null = null;

/**
 * Builds the three JS bundles with a metafile (`bun build --metafile`, in a child
 * process like the real build) and resolves to all their inputs.
 */
export function metafileInputs(): Promise<string[]> {
  inputs ??= (async () => {
    const all: string[] = [];
    for (const [name, group] of Object.entries(JS_ENTRY_POINTS)) {
      const out = mkdtempSync(join(tmpdir(), `qrshare-meta-${name}-`));
      const meta = join(out, "meta.json");
      const proc = Bun.spawn(
        [process.execPath, "build", ...group, "--target=browser", `--outdir=${join(out, "js")}`, `--metafile=${meta}`],
        { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
      );
      const [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
      if (code !== 0) throw new Error(`metafile build failed (${code}):\n${stderr}`);
      all.push(...Object.keys((JSON.parse(readFileSync(meta, "utf8")) as { inputs: object }).inputs));
    }
    return all;
  })();
  return inputs;
}
