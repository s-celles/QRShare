import { describe, expect, it } from "bun:test";
import { NEW_ORIGIN, OLD_BASE, newPathFor, redirectTarget } from "../../src/redirect/target";

/** What `location` would hold for an address typed or linked on the old site. */
function loc(address: string) {
  const u = new URL(address, "https://s-celles.github.io");
  return { pathname: u.pathname, search: u.search, hash: u.hash };
}

describe("newPathFor (REQ-MOV-003)", () => {
  it("maps the allow-listed paths", () => {
    expect(OLD_BASE).toBe("/QRShare/");
    expect(newPathFor("/QRShare/")).toBe("/");
    expect(newPathFor("/QRShare/index.html")).toBe("/");
    expect(newPathFor("/QRShare/LICENSE")).toBe("/LICENSE");
    expect(newPathFor("/QRShare/THIRD-PARTY-NOTICES")).toBe("/THIRD-PARTY-NOTICES");
    expect(newPathFor("/QRShare/manifest.webmanifest")).toBe("/manifest.webmanifest");
  });

  it("sends every other path to the root", () => {
    for (const p of [
      "/QRShare",
      "/QRShare/does/not/exist",
      "/QRShare/main.3bpzarjn.js",
      "/QRShare/sw.js",
      "/QRShare/LICENSE/",
      "/QRShare/license",
      "/QRShare/%4CICENSE",
      "/QRShare/assets/icon.svg",
      "/",
      "/other/LICENSE",
      "/evil.example",
      "",
    ]) {
      expect(newPathFor(p)).toBe("/");
    }
  });
});

describe("redirectTarget (REQ-MOV-001, REQ-MOV-003)", () => {
  it("redirects the root and index.html to the new root", () => {
    expect(redirectTarget(loc("/QRShare/"))).toBe("https://qrsharix.github.io/");
    expect(redirectTarget(loc("/QRShare/index.html"))).toBe("https://qrsharix.github.io/");
  });

  it("keeps the query and the fragment of a deep link on a missing path", () => {
    expect(redirectTarget(loc("/QRShare/does/not/exist?x=1#/scan"))).toBe("https://qrsharix.github.io/?x=1#/scan");
  });

  it("redirects LICENSE to the new LICENSE", () => {
    expect(redirectTarget(loc("/QRShare/LICENSE"))).toBe("https://qrsharix.github.io/LICENSE");
  });

  it("keeps a send-fragment handoff byte for byte", () => {
    const hash =
      "#/send?policy=prefer-airgap&enc=deflate-b64u&name=note.md&type=text%2Fmarkdown&data=U1bwyy9J5eLySM3JyddRKM8vyklR5AIA";
    expect(redirectTarget(loc(`/QRShare/${hash}`))).toBe(`https://qrsharix.github.io/${hash}`);
  });

  it("keeps documentation links", () => {
    expect(redirectTarget(loc("/QRShare/#/docs?page=user-guide&lang=fr"))).toBe(
      "https://qrsharix.github.io/#/docs?page=user-guide&lang=fr",
    );
  });

  it("keeps '+', '%' sequences and Unicode exactly as the browser encoded them", () => {
    const l = loc("/QRShare/?q=a+b%2Bc#/send?text=caf%C3%A9+%25&data=ab-_+/");
    const t = redirectTarget(l);
    const u = new URL(t);
    expect(u.search).toBe(l.search);
    expect(u.hash).toBe(l.hash);
    const unicode = loc("/QRShare/#/send?text=été ✓ عربي");
    expect(new URL(redirectTarget(unicode)).hash).toBe(unicode.hash);
  });
});

describe("open-redirect corpus (REQ-MOV-004)", () => {
  const crafted = [
    "/QRShare/#@evil.example",
    "/QRShare/#//evil.example",
    "/QRShare/?//evil.example",
    "/QRShare/?@evil.example",
    "/QRShare/#\\\\evil.example",
    "/QRShare/#javascript:alert(1)",
    "/QRShare/#/x\nhttps://evil.example",
    "/QRShare/#/x\thttps://evil.example",
    "/QRShare//evil.example",
    "/QRShare/\\\\evil.example",
    "/QRShare/%2F%2Fevil.example",
    "/QRShare/../../x",
    "/evil.example",
  ];

  for (const address of crafted) {
    it(`stays on ${NEW_ORIGIN}: ${JSON.stringify(address)}`, () => {
      expect(new URL(redirectTarget(loc(address))).origin).toBe(NEW_ORIGIN);
    });
  }

  it("stays on the new origin for raw location values never produced by a browser", () => {
    const raw = [
      { pathname: "//evil.example/", search: "", hash: "" },
      { pathname: "/QRShare/", search: "?x", hash: "#@evil.example:80" },
      { pathname: "/QRShare/", search: "//evil.example", hash: "//evil.example" },
      { pathname: "https://evil.example/", search: "", hash: "" },
      { pathname: "/QRShare/", search: "\u0000", hash: " " },
    ];
    for (const l of raw) expect(new URL(redirectTarget(l)).origin).toBe(NEW_ORIGIN);
  });
});
