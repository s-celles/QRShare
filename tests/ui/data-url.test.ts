import { describe, expect, it } from "bun:test";
import { dataUrlToBlob } from "../../src/ui/data-url";

const bytes = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

describe("dataUrlToBlob (REQ-REL-034)", () => {
  it("decodes a base64 data URL and keeps its MIME type", async () => {
    const blob = dataUrlToBlob("data:image/png;base64,iVBORw0KGgo=");
    expect(blob.type).toBe("image/png");
    expect(await bytes(blob)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it("decodes a percent-encoded data URL, with parameters", async () => {
    const blob = dataUrlToBlob("data:text/plain;charset=utf-8,h%C3%A9llo%20world");
    expect(blob.type).toBe("text/plain;charset=utf-8");
    expect(await blob.text()).toBe("héllo world");
  });

  it("percent-decodes to UTF-8 bytes, with raw non-ASCII characters and emoji kept intact", async () => {
    const blob = dataUrlToBlob("data:text/plain;charset=utf-8,%F0%9F%98%80 😀 é%C3%A9 %zz 100%");
    expect(await blob.text()).toBe("😀 😀 éé %zz 100%");
    expect(await bytes(dataUrlToBlob("data:,%F0%9F%98%80"))).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(await bytes(dataUrlToBlob("data:,😀"))).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(await blob.text()).not.toContain("\uFFFD");
  });

  it("defaults to text/plain;charset=US-ASCII without a type", async () => {
    const blob = dataUrlToBlob("data:,a%2Cb");
    expect(blob.type).toBe("text/plain;charset=us-ascii");
    expect(await blob.text()).toBe("a,b");
  });

  it("rejects strings that are not data URLs", () => {
    expect(() => dataUrlToBlob("blob:https://example.org/x")).toThrow();
    expect(() => dataUrlToBlob("data:image/png;base64")).toThrow();
  });
});
