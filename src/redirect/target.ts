/**
 * Target of the redirect from the former address (REQ-MOV-001, REQ-MOV-003, REQ-MOV-004).
 * Pure: no DOM access, so it is tested directly.
 */

/** The new home of QRShare. */
export const NEW_ORIGIN = "https://qrsharix.github.io";
/** Where the old deployment lived on https://s-celles.github.io. */
export const OLD_BASE = "/QRShare/";

/**
 * The only old paths with a counterpart of their own. The lookup is an exact
 * match on the raw (still percent-encoded) path, and the old path is never
 * concatenated into the target, which rules out `//host` and `\host` tricks.
 */
const PATH_MAP: Readonly<Record<string, string>> = {
  "": "/",
  "index.html": "/",
  LICENSE: "/LICENSE",
  "THIRD-PARTY-NOTICES": "/THIRD-PARTY-NOTICES",
  "manifest.webmanifest": "/manifest.webmanifest",
};

/** Old path → new path, from a fixed allow-list; anything else → "/". */
export function newPathFor(oldPathname: string): string {
  if (!oldPathname.startsWith(OLD_BASE)) return "/";
  const rest = oldPathname.slice(OLD_BASE.length);
  return Object.prototype.hasOwnProperty.call(PATH_MAP, rest) ? PATH_MAP[rest] : "/";
}

/**
 * Always returns an absolute URL whose origin is NEW_ORIGIN: the mapped path,
 * then the query and the fragment as the browser holds them (already
 * percent-encoded, so the setters keep them byte for byte).
 */
export function redirectTarget(loc: Pick<Location, "pathname" | "search" | "hash">): string {
  const fallback = `${NEW_ORIGIN}/`;
  try {
    const url = new URL(newPathFor(loc.pathname), fallback);
    // The search and hash setters cannot change the scheme, host or port.
    url.search = loc.search;
    url.hash = loc.hash;
    return url.origin === NEW_ORIGIN ? url.href : fallback;
  } catch {
    return fallback;
  }
}
