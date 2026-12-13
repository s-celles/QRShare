/**
 * File-name sanitising shared by the app handoff paths (REQ-HANDOFF-003, REQ-HANDOFF-010).
 */

/** Last path segment (split on `/` and `\`), trimmed; null for "", "." and "..". */
export function lastPathSegment(name: string): string | null {
  const segment = name.split(/[\\/]/).pop()?.trim() ?? "";
  return segment === "" || segment === "." || segment === ".." ? null : segment;
}

/**
 * C0 and C1 controls, DEL, bidirectional formatting characters (no
 * `note<U+202E>txt.exe` spoofing), line and paragraph separators, and the BOM.
 */
const FORBIDDEN = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/;
const MAX_NAME_BYTES = 255;

/**
 * Name of a file passed in a QRShare address (REQ-HANDOFF-010): the last path
 * segment, without control, bidirectional, separator or BOM characters, at most 255 UTF-8
 * bytes. Null when the name is not allowed.
 */
export function safeFragmentFileName(name: string): string | null {
  const segment = lastPathSegment(name);
  if (segment === null || FORBIDDEN.test(segment)) return null;
  if (new TextEncoder().encode(segment).length > MAX_NAME_BYTES) return null;
  return segment;
}
