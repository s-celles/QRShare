import { describe, expect, it } from "bun:test";
import { MESSAGES, pickLocale, type NoticeLocale } from "../../src/redirect/messages";

const LOCALES: NoticeLocale[] = ["en", "fr", "ar"];

describe("notice translations (REQ-MOV-013)", () => {
  it("has the same non-empty keys in English, French and Arabic", () => {
    const keys = Object.keys(MESSAGES.en).sort();
    expect(keys).toEqual(
      ["clearDataWarning", "dataStays", "identity", "importHint", "moved", "noUpdates", "open", "reinstall", "saveContacts", "title"].sort(),
    );
    for (const l of LOCALES) {
      expect(Object.keys(MESSAGES[l]).sort()).toEqual(keys);
      for (const k of keys) expect((MESSAGES[l] as unknown as Record<string, string>)[k].trim().length).toBeGreaterThan(0);
    }
  });

  it("names the new address and warns about clearing the shared origin (REQ-MOV-011, REQ-MOV-015)", () => {
    for (const l of LOCALES) {
      expect(MESSAGES[l].moved).toContain("https://qrsharix.github.io/");
      expect(MESSAGES[l].clearDataWarning).toContain("s-celles.github.io");
      expect(MESSAGES[l].clearDataWarning).toContain("Progressive Web Office");
      expect(MESSAGES[l].clearDataWarning).toContain("CAScad");
    }
  });

  it("contains no markup: the notice is rendered with textContent", () => {
    for (const l of LOCALES) for (const v of Object.values(MESSAGES[l])) expect(v).not.toMatch(/[<>]/);
  });
});

describe("pickLocale (REQ-MOV-013)", () => {
  it("prefers the language stored by the old app", () => {
    expect(pickLocale("fr", ["en-US"])).toBe("fr");
    expect(pickLocale("ar", ["fr"])).toBe("ar");
    expect(pickLocale("en", ["ar"])).toBe("en");
  });

  it("falls through 'auto', unknown and missing values to the browser languages", () => {
    expect(pickLocale("auto", ["fr-CA", "en"])).toBe("fr");
    expect(pickLocale(null, ["ar-EG"])).toBe("ar");
    expect(pickLocale("de", ["de-DE", "ar"])).toBe("ar");
    expect(pickLocale(undefined, ["FR"])).toBe("fr");
  });

  it("defaults to English", () => {
    expect(pickLocale(null, ["de"])).toBe("en");
    expect(pickLocale(null, [])).toBe("en");
    expect(pickLocale("auto", undefined)).toBe("en");
  });
});
