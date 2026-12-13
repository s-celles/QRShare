#!/usr/bin/env bun
/**
 * Local stand-in for GitHub Pages at https://s-celles.github.io/QRShare/, to check the
 * redirect site and the transition of an old install (docs/legacy-redirect.md):
 *
 *   bun run serve --root <dir> [--port 8080]
 *
 * serves <dir> at http://localhost:<port>/QRShare/, like Pages does:
 * - `/QRShare` redirects to `/QRShare/`, and a directory serves its index.html;
 * - a missing path gets <dir>/404.html with status 404 (plain 404 if there is none);
 * - POST (and every method other than GET and HEAD) gets 405;
 * - the usual MIME types. Responses are sent with `Cache-Control: no-cache`, so that
 *   swapping <dir> takes effect at once (Pages sends max-age=600).
 *
 * localhost is a secure context: service workers and installation work there.
 */
import { existsSync, statSync } from "fs";
import { extname, join, resolve, sep } from "path";

const BASE = "/QRShare/";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

const root = resolve(arg("--root") ?? "dist");
const port = Number(arg("--port") ?? process.env.PORT ?? 8080);
if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`error: ${root} is not a directory (build it first: bun run build)`);
  process.exit(1);
}

function fileResponse(path: string, status = 200, method = "GET"): Response {
  const type = MIME[extname(path)] ?? (extname(path) === "" ? "text/plain; charset=utf-8" : "application/octet-stream");
  const headers = { "Content-Type": type, "Cache-Control": "no-cache" };
  return new Response(method === "HEAD" ? null : Bun.file(path), { status, headers });
}

/** The file for a request path under BASE, or null; never leaves root. */
function lookup(pathname: string): string | null {
  let rel: string;
  try {
    rel = decodeURIComponent(pathname.slice(BASE.length));
  } catch {
    return null;
  }
  const path = resolve(root, rel);
  if (path !== root && !path.startsWith(root + sep)) return null;
  if (!existsSync(path)) return null;
  if (statSync(path).isDirectory()) {
    const index = join(path, "index.html");
    return existsSync(index) ? index : null;
  }
  return path;
}

const server = Bun.serve({
  port,
  hostname: "localhost",
  fetch(req) {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      return new Response("405 Not Allowed\n", { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    if (url.pathname === BASE.slice(0, -1)) {
      return new Response(null, { status: 301, headers: { Location: BASE + url.search } });
    }
    const file = url.pathname.startsWith(BASE) ? lookup(url.pathname) : null;
    if (file) return fileResponse(file, 200, req.method);
    const notFound = join(root, "404.html");
    if (url.pathname.startsWith(BASE) && existsSync(notFound)) return fileResponse(notFound, 404, req.method);
    return new Response("404 Not Found\n", { status: 404, headers: { "Content-Type": "text/plain" } });
  },
});

console.log(`Serving ${root} at http://localhost:${server.port}${BASE}`);
