import { describe, expect, it } from "bun:test";
import { assetUrl } from "../../src/asset-url";

describe("assetUrl (REQ-REL-044)", () => {
  it("resolves against the document base, not the full location", () => {
    expect(assetUrl("encode-worker.js", "https://host.example/vendor/qrshare/index.html")).toBe(
      "https://host.example/vendor/qrshare/encode-worker.js",
    );
    expect(assetUrl("cimbar/cimbar-send-worker.js", "app://localhost/qrshare/")).toBe(
      "app://localhost/qrshare/cimbar/cimbar-send-worker.js",
    );
  });

  it("uses document.baseURI by default (a <base> element wins over the page URL)", () => {
    const g = globalThis as { document?: unknown };
    const previous = g.document;
    g.document = { baseURI: "https://cdn.example/qrshare/1.0/" };
    try {
      expect(assetUrl("decode-worker.js")).toBe("https://cdn.example/qrshare/1.0/decode-worker.js");
    } finally {
      g.document = previous;
    }
  });
});
