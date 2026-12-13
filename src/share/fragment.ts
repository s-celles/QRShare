/**
 * Text file handoff through the URL fragment (REQ-HANDOFF-009..019, REQ-HANDOFF-021, REQ-HANDOFF-023).
 *
 * `#/send?enc=deflate-b64u&name=note.md&type=text%2Fmarkdown&data=…` hands
 * QRShare a named text file through the address alone, for applications that
 * have no `window.opener` (for example a desktop app opening the system
 * browser). Pure parsing, no DOM; see `.claude/specs/send-fragment-file.md`.
 */
import { Inflate } from "fflate";
import { pendingFileMimeType } from "@/ui/shared-file";
import { safeFragmentFileName } from "./file-name";

/** Feature advertised in `qrshare_handoff.features` of the web app manifest (REQ-HANDOFF-023). */
export const SEND_FRAGMENT_FEATURE = "send-file-fragment";
/** Largest decompressed or file payload taken from an address (REQ-HANDOFF-016, REQ-HANDOFF-019). */
export const FRAGMENT_MAX_BYTES = 1_048_576;
/** Longest encoded `data` accepted, checked before any decoding (≥ base64url of a stored-deflate 1 MiB). */
export const FRAGMENT_MAX_ENCODED_CHARS = 1_400_000;
export const FRAGMENT_ENCODINGS = ["deflate-b64u"] as const;
/** Parameters that carry the payload and are removed from the address (REQ-HANDOFF-021). */
export const PAYLOAD_PARAMS = ["data", "text", "enc", "name", "type"] as const;
/** Smallest step of compressed bytes fed to the inflater: DEFLATE's ~1032:1 ratio bounds its output to ~66 KB. */
export const INFLATE_STEP_BYTES = 64;
/** Largest step, used while the output is far below the cap (keeps stored, incompressible streams linear). */
export const INFLATE_MAX_STEP_BYTES = 65_536;
/** Largest output of one compressed byte in DEFLATE (258 bytes for 2 bits). */
const DEFLATE_MAX_RATIO = 1032;

export type SendPayloadError = "unsupportedEncoding" | "badBase64" | "badDeflate" | "tooLarge" | "notUtf8" | "badName" | "badType";

export type SendPayload =
  | { kind: "none" }
  | { kind: "text"; text: string }
  | { kind: "file"; file: File }
  | { kind: "error"; error: SendPayloadError };

export class FragmentError extends Error {
  constructor(
    readonly code: SendPayloadError,
    /** Bytes inflated when a `tooLarge` inflation was stopped. */
    readonly inflatedBytes?: number,
  ) {
    super(code);
    this.name = "FragmentError";
  }
}

// --- base64url (RFC 4648 §5), strict, no padding --------------------------------------------

const B64U_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64U_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64U_ALPHABET.length; i++) table[B64U_ALPHABET.charCodeAt(i)] = i;
  return table;
})();

/** Decode unpadded base64url; throws `FragmentError("badBase64")` on anything else. */
export function decodeBase64Url(value: string): Uint8Array {
  if (value.length > FRAGMENT_MAX_ENCODED_CHARS || value.length % 4 === 1) throw new FragmentError("badBase64");
  const out = new Uint8Array(Math.floor((value.length * 3) / 4));
  let acc = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const digit = code < 128 ? B64U_LOOKUP[code] : -1;
    if (digit < 0) throw new FragmentError("badBase64");
    acc = ((acc << 6) | digit) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  // Leftover bits of the last quantum (non-canonical or not) are ignored.
  return out;
}

// --- capped raw DEFLATE inflation -----------------------------------------------------------

/**
 * Inflate raw DEFLATE (RFC 1951), stopping as soon as the output exceeds
 * `maxBytes` (REQ-HANDOFF-016). The input is fed in slices sized so that even
 * at DEFLATE's maximum ratio a slice cannot take the output more than one
 * `stepBytes` slice (~66 KB) past the cap: a slice is never smaller than
 * `stepBytes`, and grows up to 64 KiB only while the room left under the cap
 * could absorb its worst-case output.
 */
export function inflateRawCapped(input: Uint8Array, maxBytes = FRAGMENT_MAX_BYTES, stepBytes = INFLATE_STEP_BYTES): Uint8Array {
  // fflate returns an empty output for an empty input, without an error.
  if (input.length === 0) throw new FragmentError("badDeflate");
  const parts: Uint8Array[] = [];
  let total = 0;
  const inflater = new Inflate((chunk) => {
    total += chunk.length;
    if (total > maxBytes) throw new FragmentError("tooLarge", total);
    if (chunk.length) parts.push(chunk);
  });
  try {
    // fflate throws "unexpected EOF" when the final push ends before the stream's final block.
    for (let i = 0; i < input.length; ) {
      const room = Math.max(0, maxBytes - total);
      const step = Math.min(INFLATE_MAX_STEP_BYTES, Math.max(stepBytes, Math.floor(room / DEFLATE_MAX_RATIO)));
      const end = Math.min(input.length, i + step);
      inflater.push(input.subarray(i, end), end === input.length);
      i = end;
    }
  } catch (e) {
    if (e instanceof FragmentError) throw e;
    throw new FragmentError("badDeflate");
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// --- media type (RFC 9110 §8.3.1) -----------------------------------------------------------

const TOKEN = "[!#$%&'*+.^_`|~0-9A-Za-z-]+";
const QUOTED = '"(?:[\\t \\x21\\x23-\\x5B\\x5D-\\x7E\\x80-\\xFF]|\\\\[\\t \\x21-\\x7E\\x80-\\xFF])*"';
const PARAMETER = `[ \\t]*;[ \\t]*(${TOKEN})=(${TOKEN}|${QUOTED})`;
const MEDIA_TYPE = new RegExp(`^[ \\t]*(${TOKEN})/(${TOKEN})((?:${PARAMETER})*)[ \\t]*$`);
const PARAMETER_G = new RegExp(PARAMETER, "g");
const MAX_MEDIA_TYPE_CHARS = 255;

/**
 * A `text/*` media type, normalised to `<essence>; charset=utf-8`, or null
 * when it is malformed, not text, or declares a charset other than UTF-8
 * (REQ-HANDOFF-011).
 */
export function parseTextMimeType(value: string): string | null {
  if (value.length > MAX_MEDIA_TYPE_CHARS) return null;
  const match = MEDIA_TYPE.exec(value);
  if (!match) return null;
  const [, type, subtype, params] = match;
  if (type.toLowerCase() !== "text") return null;
  for (const [, name, raw] of params.matchAll(PARAMETER_G)) {
    if (name.toLowerCase() !== "charset") continue;
    const charset = (raw.startsWith('"') ? raw.slice(1, -1).replace(/\\(.)/g, "$1") : raw).toLowerCase();
    if (charset !== "utf-8" && charset !== "utf8") return null;
  }
  return `text/${subtype.toLowerCase()}; charset=utf-8`;
}

/** Default file name for a text type (REQ-HANDOFF-012); never `message.txt`, which marks the text path. */
export function fileNameForType(mime: string): string {
  const essence = mime.split(";")[0].trim().toLowerCase();
  if (essence === "text/markdown") return "note.md";
  if (essence === "text/csv") return "note.csv";
  return "note.txt";
}

const TEXT_PLAIN = "text/plain; charset=utf-8";

/** Type of a named file without `type`: from its extension when it is text, else plain text. */
function typeForName(name: string): string {
  const known = pendingFileMimeType({ filename: name, buffer: new ArrayBuffer(0) });
  return (known.startsWith("text/") && parseTextMimeType(known)) || TEXT_PLAIN;
}

// --- raw address check ---------------------------------------------------------------------

/** Bytes of an `application/x-www-form-urlencoded` value: `+` is a space, `%XX` a byte, any other escape literal. */
function formValueBytes(value: string): Uint8Array {
  const literal = new TextEncoder();
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "+") bytes.push(0x20);
    else if (c === "%" && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const cp = value.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      for (const b of literal.encode(ch)) bytes.push(b);
      i += ch.length - 1;
    }
  }
  return new Uint8Array(bytes);
}

const isUtf8 = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
};

/**
 * Whether the payload that `URLSearchParams` would read from `query` (the
 * first `data`, else the first `text`) is valid UTF-8 before decoding.
 * `URLSearchParams` silently replaces invalid sequences with U+FFFD, so the
 * file path checks the raw address with this (REQ-HANDOFF-018).
 */
export function rawPayloadIsUtf8(query: string): boolean {
  const pairs = query
    .split("&")
    .filter((p) => p !== "")
    .map((p) => {
      const eq = p.indexOf("=");
      const rawName = eq < 0 ? p : p.slice(0, eq);
      return { name: new URLSearchParams(`${rawName}=`).keys().next().value, value: eq < 0 ? "" : p.slice(eq + 1) };
    });
  const raw = pairs.find((p) => p.name === "data") ?? pairs.find((p) => p.name === "text");
  return raw === undefined || isUtf8(formValueBytes(raw.value));
}

// --- payload --------------------------------------------------------------------------------

function payloadBytes(raw: string, encoded: boolean): Uint8Array {
  if (encoded) return inflateRawCapped(decodeBase64Url(raw));
  // Every UTF-16 code unit encodes to at least one UTF-8 byte: a cheap check before encoding.
  if (raw.length > FRAGMENT_MAX_BYTES) throw new FragmentError("tooLarge");
  // URLSearchParams has already turned invalid percent-encoded UTF-8 into U+FFFD: the caller
  // checks the raw address with `rawPayloadIsUtf8` (option `rawQuery`).
  const bytes = new TextEncoder().encode(raw);
  if (bytes.length > FRAGMENT_MAX_BYTES) throw new FragmentError("tooLarge");
  return bytes;
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new FragmentError("notUtf8");
  }
}

export interface ParseSendPayloadOptions {
  /**
   * The query of the address as typed (before percent-decoding), when known.
   * Plain file data whose percent-encoding is not UTF-8 is then rejected as
   * `notUtf8` instead of being sent with U+FFFD substitutes (REQ-HANDOFF-018).
   */
  rawQuery?: string;
}

/**
 * Read the payload of a `#/send` address. The first failing check wins:
 * encoding, name, type, then the content (REQ-HANDOFF-009..019).
 */
export function parseSendPayload(params: URLSearchParams, options: ParseSendPayloadOptions = {}): SendPayload {
  const raw = params.get("data") ?? params.get("text") ?? "";
  if (!raw) return { kind: "none" };
  const isFile = params.has("name") || params.has("type");
  const enc = params.get("enc");
  if (enc !== null && enc !== "deflate-b64u") return { kind: "error", error: "unsupportedEncoding" };
  // Legacy text path, unchanged (REQ-HANDOFF-019).
  if (!isFile && enc === null) return { kind: "text", text: raw };

  let name: string | null = null;
  let type: string | null = null;
  if (params.has("name")) {
    name = safeFragmentFileName(params.get("name") ?? "");
    if (name === null) return { kind: "error", error: "badName" };
  }
  if (params.has("type")) {
    type = parseTextMimeType(params.get("type") ?? "");
    if (type === null) return { kind: "error", error: "badType" };
  }

  try {
    const bytes = payloadBytes(raw, enc !== null);
    if (enc === null && options.rawQuery !== undefined && !rawPayloadIsUtf8(options.rawQuery)) throw new FragmentError("notUtf8");
    const text = decodeUtf8(bytes);
    if (!isFile) return { kind: "text", text };
    const fileType = type ?? typeForName(name ?? "");
    const fileName = name ?? fileNameForType(fileType);
    return { kind: "file", file: new File([bytes as Uint8Array<ArrayBuffer>], fileName, { type: fileType }) };
  } catch (e) {
    if (e instanceof FragmentError) return { kind: "error", error: e.code };
    throw e;
  }
}

/** The parameters left in the address once the payload has been read (REQ-HANDOFF-021). */
export function withoutPayloadParams(params: URLSearchParams): URLSearchParams {
  const drop: ReadonlySet<string> = new Set(PAYLOAD_PARAMS);
  const rest = new URLSearchParams();
  for (const [key, value] of params) if (!drop.has(key)) rest.append(key, value);
  return rest;
}
