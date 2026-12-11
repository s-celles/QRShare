/** File names taken from an address payload (REQ-HANDOFF-010). */
import { describe, expect, it } from "bun:test";
import { lastPathSegment, safeFragmentFileName } from "@/share/file-name";

describe("lastPathSegment", () => {
  it("keeps the last segment, split on / and \\, trimmed", () => {
    expect(lastPathSegment("a/b\\c.md")).toBe("c.md");
    expect(lastPathSegment("  x  ")).toBe("x");
    expect(lastPathSegment("note.md")).toBe("note.md");
  });

  it("returns null for empty, . and .. segments", () => {
    for (const name of ["", ".", "..", "a/", "a/ ", "x/..", "  "]) expect(lastPathSegment(name)).toBeNull();
  });
});

describe("safeFragmentFileName (REQ-HANDOFF-010)", () => {
  it("rejects C0/C1 controls, DEL, bidirectional formatting characters, U+2028/U+2029 and U+FEFF", () => {
    for (const ch of [
      "\u0000", "\n", "\t", "\u001F", "\u007F", // C0 and DEL
      "\u0080", "\u0085", "\u009F", // C1
      "\u061C", "\u200E", "\u200F", "\u202A", "\u202E", "\u2066", "\u2069", // bidirectional formatting
      "\u2028", "\u2029", "\uFEFF", // line/paragraph separators, BOM
    ]) {
      expect(safeFragmentFileName(`a${ch}b.md`)).toBeNull();
    }
  });

  it("rejects names over 255 UTF-8 bytes and accepts 255", () => {
    expect(safeFragmentFileName("\u00E9".repeat(128))).toBeNull(); // 256 bytes
    expect(safeFragmentFileName("a".repeat(255))).toBe("a".repeat(255));
    expect(safeFragmentFileName("a".repeat(256))).toBeNull();
  });

  it("accepts accented and Arabic names, and keeps the last segment", () => {
    expect(safeFragmentFileName("R\u00E9union 2026.md")).toBe("R\u00E9union 2026.md");
    expect(safeFragmentFileName("\u0645\u0644\u0627\u062D\u0638\u0629.md")).toBe("\u0645\u0644\u0627\u062D\u0638\u0629.md");
    expect(safeFragmentFileName("../../etc/note.md")).toBe("note.md");
  });

  it("rejects empty, . and ..", () => {
    expect(safeFragmentFileName("")).toBeNull();
    expect(safeFragmentFileName("..")).toBeNull();
  });
});
