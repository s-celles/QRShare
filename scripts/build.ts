#!/usr/bin/env bun
/**
 * Builds the legacy redirect site (deployed at https://s-celles.github.io/QRShare/):
 *
 *   redirect.js           src/redirect/main.ts, classic script, fixed name
 *   sw.js                 src/redirect/sw.ts, final classic service worker (REQ-MOV-020)
 *   redirect.css          src/redirect/redirect.css
 *   index.html, 404.html  index.html template, relative and /QRShare/ URLs (REQ-MOV-002)
 *   manifest.webmanifest  legacy manifest (REQ-MOV-030..032)
 *   assets/icon*          the five icons, unchanged bytes
 *
 * LICENSE is deliberately not copied: /QRShare/LICENSE then reaches 404.html, which
 * redirects to the new /LICENSE (REQ-MOV-003). No git command is run.
 *
 * Options: `--outdir <dir>` or `QRSHARE_DIST=<dir>` (default dist/). The repository,
 * its ancestors, the home directory and the source folders are refused.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join, relative, resolve, sep } from "path";

const ROOT = resolve(import.meta.dir, "..");

const ICONS = ["icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png"] as const;
const PROTECTED = ["src", "scripts", "tests", "docs", "assets", "node_modules", ".git", ".github"];

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function resolveOutDir(argv: string[], env: Record<string, string | undefined>): string {
  const i = argv.indexOf("--outdir");
  let dir: string | undefined;
  if (i >= 0) {
    dir = argv[i + 1];
    if (!dir || dir.startsWith("--")) fail("--outdir needs a directory");
  } else {
    dir = env.QRSHARE_DIST || join(ROOT, "dist");
  }
  const out = resolve(ROOT, dir);
  const isAncestorOrSelfOfRoot = out === ROOT || ROOT.startsWith(out.endsWith(sep) ? out : out + sep);
  if (isAncestorOrSelfOfRoot || out === resolve(homedir())) {
    fail(`refusing to clean ${out} (the repository, one of its ancestors or the home directory)`);
  }
  for (const name of PROTECTED) {
    const p = join(ROOT, name);
    if (out === p || out.startsWith(p + sep)) fail(`refusing to clean ${out} (inside ${name}/)`);
  }
  return out;
}

const DIST = resolveOutDir(process.argv.slice(2), process.env);

async function bundle(entry: string, name: string): Promise<void> {
  const result = await Bun.build({
    entrypoints: [join(ROOT, entry)],
    outdir: DIST,
    naming: name,
    target: "browser",
    format: "iife",
    minify: true,
  });
  const problems = result.logs.filter((log) => log.level === "error" || log.level === "warning");
  if (!result.success || problems.length > 0) {
    console.error(problems.map(String).join("\n"));
    fail(`bundling ${entry} failed or warned`);
  }
}

/** The page template, without its comments, with every {{BASE}} replaced. */
function renderPage(template: string, base: string): string {
  return template.replace(/\n?[ \t]*<!--[\s\S]*?-->/g, "").replaceAll("{{BASE}}", base);
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, "assets"), { recursive: true });

await bundle("src/redirect/main.ts", "redirect.js");
await bundle("src/redirect/sw.ts", "sw.js");
copyFileSync(join(ROOT, "src/redirect/redirect.css"), join(DIST, "redirect.css"));

const template = readFileSync(join(ROOT, "index.html"), "utf8");
writeFileSync(join(DIST, "index.html"), renderPage(template, ""));
// GitHub Pages serves 404.html at the requested deep path: relative URLs would break.
writeFileSync(join(DIST, "404.html"), renderPage(template, "/QRShare/"));

copyFileSync(join(ROOT, "manifest.webmanifest"), join(DIST, "manifest.webmanifest"));
for (const icon of ICONS) copyFileSync(join(ROOT, "assets", icon), join(DIST, "assets", icon));

if (!existsSync(join(DIST, "redirect.js")) || !existsSync(join(DIST, "sw.js"))) fail("bundles missing");
console.log(`Redirect site built: ${relative(process.cwd(), DIST) || "."}`);
