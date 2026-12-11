/**
 * Text file handoff through the URL fragment (REQ-HANDOFF-009..025):
 * `#/send?enc=deflate-b64u&name=…&type=…&data=…`.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { deflateSync } from "fflate";
import {
  FRAGMENT_MAX_BYTES,
  FRAGMENT_MAX_ENCODED_CHARS,
  FragmentError,
  PAYLOAD_PARAMS,
  SEND_FRAGMENT_FEATURE,
  type SendPayload,
  type SendPayloadError,
  decodeBase64Url,
  fileNameForType,
  inflateRawCapped,
  parseSendPayload,
  parseTextMimeType,
  rawPayloadIsUtf8,
  withoutPayloadParams,
} from "@/share/fragment";
import { en } from "@/ui/translations/en";

/** Test-local base64url encoder (no padding). */
function b64u(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const encoded = (bytes: Uint8Array, level: 0 | 9 = 9) => b64u(deflateSync(bytes, { level }));

/** Deterministic pseudo-random bytes (xorshift32). */
function prng(length: number, seed = 0x9e3779b9): Uint8Array {
  const out = new Uint8Array(length);
  let x = seed;
  for (let i = 0; i < length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    out[i] = x & 0xff;
  }
  return out;
}

function errorCode(fn: () => unknown): SendPayloadError | "none" {
  try {
    fn();
    return "none";
  } catch (e) {
    expect(e).toBeInstanceOf(FragmentError);
    return (e as FragmentError).code;
  }
}

const parse = (query: Record<string, string> | string): SendPayload => parseSendPayload(new URLSearchParams(query));

async function fileOf(result: SendPayload): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  expect(result.kind).toBe("file");
  if (result.kind !== "file") throw new Error("not a file");
  return { name: result.file.name, type: result.file.type, bytes: new Uint8Array(await result.file.arrayBuffer()) };
}

describe("parseTextMimeType (REQ-HANDOFF-011)", () => {
  it("normalises text types to essence; charset=utf-8", () => {
    expect(parseTextMimeType("text/markdown")).toBe("text/markdown; charset=utf-8");
    expect(parseTextMimeType('Text/Markdown; charset="UTF-8"')).toBe("text/markdown; charset=utf-8");
    expect(parseTextMimeType("text/markdown; variant=GFM")).toBe("text/markdown; charset=utf-8");
    expect(parseTextMimeType("text/plain;charset=utf8")).toBe("text/plain; charset=utf-8");
    expect(parseTextMimeType(" text/csv ; header=present ")).toBe("text/csv; charset=utf-8");
    expect(parseTextMimeType("text/html")).toBe("text/html; charset=utf-8");
  });

  it("rejects non-text, non-UTF-8 and malformed types", () => {
    for (const value of [
      "text/plain; charset=iso-8859-1",
      "image/png",
      "application/json",
      "text",
      "text/",
      "/plain",
      "text/a b",
      "text/plain;;",
      "text/plain;",
      "text/plain; charset",
      'text/plain; a="unterminated',
      "text/plain\n",
      "",
      `text/${"x".repeat(251)}`,
    ]) {
      expect(parseTextMimeType(value)).toBeNull();
    }
    expect(`text/${"x".repeat(251)}`.length).toBe(256);
    expect(parseTextMimeType(`text/${"x".repeat(250)}`)).toBe(`text/${"x".repeat(250)}; charset=utf-8`);
  });
});

describe("fileNameForType (REQ-HANDOFF-012)", () => {
  it("names the file from its type", () => {
    expect(fileNameForType("text/markdown; charset=utf-8")).toBe("note.md");
    expect(fileNameForType("text/csv; charset=utf-8")).toBe("note.csv");
    expect(fileNameForType("text/plain; charset=utf-8")).toBe("note.txt");
    expect(fileNameForType("text/x-python; charset=utf-8")).toBe("note.txt");
  });
});

describe("decodeBase64Url (REQ-HANDOFF-015)", () => {
  it("round-trips lengths 0 to 5 and random bytes", () => {
    for (let n = 0; n <= 5; n++) {
      const bytes = prng(n, n + 1);
      expect([...decodeBase64Url(b64u(bytes))]).toEqual([...bytes]);
    }
    const big = prng(4099);
    expect(decodeBase64Url(b64u(big))).toEqual(big);
    expect(decodeBase64Url("-_8")).toEqual(new Uint8Array([0xfb, 0xff]));
  });

  it("ignores non-canonical trailing bits", () => {
    expect(decodeBase64Url("QQ")).toEqual(new Uint8Array([0x41]));
    expect(decodeBase64Url("QR")).toEqual(new Uint8Array([0x41]));
  });

  it("rejects padding, other characters, length 1 mod 4 and oversized input", () => {
    for (const value of ["QQ==", "QQ=", "a+bc", "a/bc", "ab c", "abcd\n", "é", "abcde"]) {
      expect(errorCode(() => decodeBase64Url(value))).toBe("badBase64");
    }
    expect(errorCode(() => decodeBase64Url("A".repeat(FRAGMENT_MAX_ENCODED_CHARS + 1)))).toBe("badBase64");
  });
});

describe("inflateRawCapped (REQ-HANDOFF-016)", () => {
  it("round-trips deflateSync at levels 0 and 9 (stored and compressed blocks)", () => {
    const text = utf8("# Note\n\nRéunion — ملاحظة\n".repeat(500));
    expect(inflateRawCapped(deflateSync(text, { level: 9 }))).toEqual(text);
    expect(inflateRawCapped(deflateSync(text, { level: 0 }))).toEqual(text);
    const random = prng(200_000);
    expect(inflateRawCapped(deflateSync(random, { level: 0 }))).toEqual(random);
    expect(inflateRawCapped(deflateSync(random, { level: 9 }))).toEqual(random);
  });

  it("accepts exactly FRAGMENT_MAX_BYTES and rejects one byte more", () => {
    expect(FRAGMENT_MAX_BYTES).toBe(1_048_576);
    const exact = new Uint8Array(FRAGMENT_MAX_BYTES).fill(0x61);
    expect(inflateRawCapped(deflateSync(exact)).length).toBe(FRAGMENT_MAX_BYTES);
    const over = new Uint8Array(FRAGMENT_MAX_BYTES + 1).fill(0x61);
    expect(errorCode(() => inflateRawCapped(deflateSync(over)))).toBe("tooLarge");
  });

  it("stops bombs after incompressible or plain prefixes within one bounded step past the cap", () => {
    const prefixes = [prng(500_000), new Uint8Array(900_000).fill(0x61), prng(FRAGMENT_MAX_BYTES - 10)];
    for (const prefix of prefixes) {
      for (const level of [0, 9] as const) {
        const bytes = new Uint8Array(prefix.length + 8 * 1024 * 1024);
        bytes.set(prefix);
        let error: unknown;
        try {
          inflateRawCapped(deflateSync(bytes, { level }));
        } catch (e) {
          error = e;
        }
        expect((error as FragmentError).code).toBe("tooLarge");
        expect((error as FragmentError).inflatedBytes).toBeLessThanOrEqual(FRAGMENT_MAX_BYTES + 70_000);
      }
    }
  });

  it("stops a DEFLATE bomb while inflating, within one bounded step past the cap", () => {
    const bomb = deflateSync(new Uint8Array(16 * 1024 * 1024), { level: 9 });
    expect(bomb.length).toBeLessThan(20_000);
    let error: unknown;
    try {
      inflateRawCapped(bomb);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(FragmentError);
    expect((error as FragmentError).code).toBe("tooLarge");
    expect((error as FragmentError).inflatedBytes).toBeGreaterThan(FRAGMENT_MAX_BYTES);
    expect((error as FragmentError).inflatedBytes).toBeLessThanOrEqual(FRAGMENT_MAX_BYTES + 70_000);
  });

  it("rejects truncated streams, invalid blocks, random bytes and empty input", () => {
    const deflated = deflateSync(utf8("hello world ".repeat(1000)), { level: 9 });
    expect(errorCode(() => inflateRawCapped(deflated.subarray(0, deflated.length - 5)))).toBe("badDeflate");
    expect(errorCode(() => inflateRawCapped(deflated.subarray(0, deflated.length >> 1)))).toBe("badDeflate");
    const stored = deflateSync(prng(5000), { level: 0 });
    expect(errorCode(() => inflateRawCapped(stored.subarray(0, stored.length - 10)))).toBe("badDeflate");
    expect(errorCode(() => inflateRawCapped(new Uint8Array([0x07, ...prng(100)])))).toBe("badDeflate"); // reserved block type
    expect(errorCode(() => inflateRawCapped(prng(500)))).toBe("badDeflate");
    expect(errorCode(() => inflateRawCapped(new Uint8Array(0)))).toBe("badDeflate");
    // A complete non-final block with no final block after it.
    expect(errorCode(() => inflateRawCapped(new Uint8Array([0x00, 0x00, 0x00, 0xff, 0xff])))).toBe("badDeflate");
  });

  it("ignores bytes after the final block", () => {
    const text = utf8("tail");
    const deflated = deflateSync(text);
    const padded = new Uint8Array(deflated.length + 50);
    padded.set(deflated);
    expect(inflateRawCapped(padded)).toEqual(text);
  });
});

describe("parseSendPayload", () => {
  it("returns none without data or text", () => {
    expect(parse("")).toEqual({ kind: "none" });
    expect(parse({ data: "" })).toEqual({ kind: "none" });
    expect(parse({ name: "note.md" })).toEqual({ kind: "none" });
  });

  it("keeps legacy data= and text= unchanged, with no cap (REQ-HANDOFF-019)", () => {
    expect(parse({ data: "Hello\nworld" })).toEqual({ kind: "text", text: "Hello\nworld" });
    expect(parse({ text: "Bonjour" })).toEqual({ kind: "text", text: "Bonjour" });
    const big = "a".repeat(FRAGMENT_MAX_BYTES + 10);
    expect(parse({ data: big })).toEqual({ kind: "text", text: big });
  });

  it("builds a file from name and/or type (REQ-HANDOFF-009, REQ-HANDOFF-012)", async () => {
    expect(await fileOf(parse({ name: "x.md", data: "# Hi" }))).toEqual({ name: "x.md", type: "text/markdown; charset=utf-8", bytes: utf8("# Hi") });
    expect(await fileOf(parse({ name: "x.png", data: "Hi" }))).toMatchObject({ name: "x.png", type: "text/plain; charset=utf-8" });
    expect(await fileOf(parse({ name: "card.vcf", data: "Hi" }))).toMatchObject({ type: "text/vcard; charset=utf-8" });
    expect(await fileOf(parse({ name: "README", data: "Hi" }))).toMatchObject({ type: "text/plain; charset=utf-8" });
    expect(await fileOf(parse({ type: "text/markdown", data: "# Hi" }))).toMatchObject({ name: "note.md", type: "text/markdown; charset=utf-8" });
    expect(await fileOf(parse({ type: "text/csv", data: "a,b" }))).toMatchObject({ name: "note.csv" });
    expect(await fileOf(parse({ type: "text/plain", data: "x" }))).toMatchObject({ name: "note.txt" });
    expect(await fileOf(parse({ name: "dir/Réunion.txt", type: "Text/Markdown; charset=UTF-8", text: "é" }))).toEqual({
      name: "Réunion.txt",
      type: "text/markdown; charset=utf-8",
      bytes: utf8("é"),
    });
  });

  it("decodes enc=deflate-b64u as a file or as text (REQ-HANDOFF-013, REQ-HANDOFF-017)", async () => {
    const markdown = "# Note\n\n- one\n- two\n";
    const data = encoded(utf8(markdown));
    expect(await fileOf(parse({ enc: "deflate-b64u", name: "note.md", type: "text/markdown", data }))).toEqual({
      name: "note.md",
      type: "text/markdown; charset=utf-8",
      bytes: utf8(markdown),
    });
    expect(parse({ enc: "deflate-b64u", data })).toEqual({ kind: "text", text: markdown });
    expect(parse({ enc: "deflate-b64u", text: encoded(utf8("stored"), 0) })).toEqual({ kind: "text", text: "stored" });
  });

  it("rejects other encodings (REQ-HANDOFF-014)", () => {
    expect(parse({ enc: "gzip", data: "x" })).toEqual({ kind: "error", error: "unsupportedEncoding" });
    expect(parse({ enc: "", data: "x" })).toEqual({ kind: "error", error: "unsupportedEncoding" });
    expect(parse({ enc: "DEFLATE-B64U", name: "a.md", data: "x" })).toEqual({ kind: "error", error: "unsupportedEncoding" });
  });

  it("reports damaged and oversized encoded payloads (REQ-HANDOFF-015, REQ-HANDOFF-016)", () => {
    expect(parse({ enc: "deflate-b64u", data: "QQ==" })).toEqual({ kind: "error", error: "badBase64" });
    const data = encoded(utf8("hello ".repeat(100)));
    expect(parse({ enc: "deflate-b64u", name: "a.md", data: data.slice(0, -4) })).toEqual({ kind: "error", error: "badDeflate" });
    const bomb = b64u(deflateSync(new Uint8Array(4 * 1024 * 1024)));
    expect(parse({ enc: "deflate-b64u", name: "a.md", data: bomb })).toEqual({ kind: "error", error: "tooLarge" });
  });

  it("rejects bytes that are not UTF-8, with and without enc (REQ-HANDOFF-018)", () => {
    const invalid = new Uint8Array([0xc3, 0x28]);
    expect(parse({ enc: "deflate-b64u", name: "a.md", data: encoded(invalid) })).toEqual({ kind: "error", error: "notUtf8" });
    expect(parse({ enc: "deflate-b64u", data: encoded(invalid) })).toEqual({ kind: "error", error: "notUtf8" });
  });

  it("rejects plain file data whose percent-encoding is not UTF-8, from the raw address (REQ-HANDOFF-018, REQ-HANDOFF-020)", () => {
    const parseRaw = (query: string) => parseSendPayload(new URLSearchParams(query), { rawQuery: query });
    expect(parseRaw("name=a.txt&data=%C3%28")).toEqual({ kind: "error", error: "notUtf8" });
    expect(parseRaw("type=text%2Fplain&text=ok%FF")).toEqual({ kind: "error", error: "notUtf8" });
    expect(parseRaw("name=a.txt&d%61ta=%C3%28")).toEqual({ kind: "error", error: "notUtf8" });
    expect(parseRaw("name=a.txt&data=%C3%A9+%E2%82%AC")).toMatchObject({ kind: "file" });
    // Without name/type (legacy text path), the content stays as before: U+FFFD.
    expect(parseRaw("data=%C3%28")).toEqual({ kind: "text", text: "\uFFFD(" });
  });

  it("checks the raw payload the same way URLSearchParams picks it", () => {
    expect(rawPayloadIsUtf8("data=%C3%A9")).toBe(true);
    expect(rawPayloadIsUtf8("data=%C3%28")).toBe(false);
    expect(rawPayloadIsUtf8("data=%E2%82")).toBe(false); // truncated sequence
    expect(rawPayloadIsUtf8("data=%ED%A0%80")).toBe(false); // encoded surrogate
    expect(rawPayloadIsUtf8("data=100%25+sure%zz%")).toBe(true); // invalid escapes stay literal, + is a space
    expect(rawPayloadIsUtf8("data=ok&data=%FF")).toBe(true); // only the first data counts
    expect(rawPayloadIsUtf8("text=%FF&data=ok")).toBe(true); // data wins over text
    expect(rawPayloadIsUtf8("data=&text=%FF")).toBe(true); // an empty data is still the one read
    expect(rawPayloadIsUtf8("text=%FF")).toBe(false);
    expect(rawPayloadIsUtf8("policy=any")).toBe(true);
    expect(rawPayloadIsUtf8("data=caf\u00E9")).toBe(true); // already-decoded characters are UTF-8
  });

  it("decodes a 1 MiB stored (level 0) stream (larger steps for incompressible data)", () => {
    const random = prng(FRAGMENT_MAX_BYTES);
    expect(inflateRawCapped(deflateSync(random, { level: 0 }))).toEqual(random);
  });

  it("keeps a leading BOM in the file bytes (REQ-HANDOFF-018)", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x41]);
    expect((await fileOf(parse({ enc: "deflate-b64u", name: "a.txt", data: encoded(bytes) }))).bytes).toEqual(bytes);
    expect((await fileOf(parse({ name: "a.txt", data: "\uFEFFA" }))).bytes).toEqual(bytes);
  });

  it("caps plain file data at FRAGMENT_MAX_BYTES of UTF-8 (REQ-HANDOFF-019)", async () => {
    expect((await fileOf(parse({ name: "a.txt", data: "a".repeat(FRAGMENT_MAX_BYTES) }))).bytes.length).toBe(FRAGMENT_MAX_BYTES);
    expect(parse({ name: "a.txt", data: "a".repeat(FRAGMENT_MAX_BYTES + 1) })).toEqual({ kind: "error", error: "tooLarge" });
    // Fewer code units than the cap, more UTF-8 bytes than the cap.
    expect(parse({ name: "a.txt", data: "é".repeat(FRAGMENT_MAX_BYTES / 2 + 1) })).toEqual({ kind: "error", error: "tooLarge" });
  });

  it("rejects bad names and types (REQ-HANDOFF-010, REQ-HANDOFF-011)", () => {
    expect(parse({ name: "..", data: "x" })).toEqual({ kind: "error", error: "badName" });
    expect(parse({ name: "", data: "x" })).toEqual({ kind: "error", error: "badName" });
    expect(parse({ name: "note\u202Etxt.exe", data: "x" })).toEqual({ kind: "error", error: "badName" });
    expect(parse({ type: "image/png", data: "x" })).toEqual({ kind: "error", error: "badType" });
    expect(parse({ type: "", data: "x" })).toEqual({ kind: "error", error: "badType" });
  });

  it("checks in a fixed order: encoding, name, type, then content", () => {
    expect(parse({ enc: "gzip", name: "..", data: "!!" })).toEqual({ kind: "error", error: "unsupportedEncoding" });
    expect(parse({ enc: "deflate-b64u", name: "..", type: "image/png", data: "!!" })).toEqual({ kind: "error", error: "badName" });
    expect(parse({ enc: "deflate-b64u", name: "a.md", type: "image/png", data: "!!" })).toEqual({ kind: "error", error: "badType" });
  });
});

describe("withoutPayloadParams (REQ-HANDOFF-021)", () => {
  it("drops the payload parameters and keeps the others in order", () => {
    const params = new URLSearchParams("policy=airgap&data=x&mode=animated-qr&text=y&return=https%3A%2F%2Fa.example%2F&enc=deflate-b64u&reply=opener&name=n.md&handoff=1&type=text%2Fplain&shared=1");
    expect(withoutPayloadParams(params).toString()).toBe("policy=airgap&mode=animated-qr&return=https%3A%2F%2Fa.example%2F&reply=opener&handoff=1&shared=1");
    expect(params.get("data")).toBe("x");
    expect([...PAYLOAD_PARAMS]).toEqual(["data", "text", "enc", "name", "type"]);
  });
});

describe("translations and manifest", () => {
  it("has an English message for every payload error (REQ-HANDOFF-020)", () => {
    const codes: SendPayloadError[] = ["unsupportedEncoding", "badBase64", "badDeflate", "tooLarge", "notUtf8", "badName", "badType"];
    for (const code of codes) expect(en[`sendChooser.payload.${code}`]).toBeString();
    expect(en["sendChooser.payload.tooLarge"]).toContain("{max}");
  });

  it("advertises send-file-fragment in the manifest (REQ-HANDOFF-023)", () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dir, "../../manifest.webmanifest"), "utf8"));
    expect(manifest.qrshare_handoff.versions).toEqual([1, 2]);
    expect(SEND_FRAGMENT_FEATURE).toBe("send-file-fragment");
    for (const feature of ["mode", "reply-opener", SEND_FRAGMENT_FEATURE]) expect(manifest.qrshare_handoff.features).toContain(feature);
  });
});
