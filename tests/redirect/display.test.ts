import { describe, expect, it } from "bun:test";
import { INSTALLED_DISPLAY_MODES, isInstalledApp } from "../../src/redirect/display";

/** A matchMedia that matches only the given display modes. */
const media = (...modes: string[]) => (q: string) => ({ matches: modes.some((m) => q === `(display-mode: ${m})`) });

describe("isInstalledApp (REQ-MOV-010)", () => {
  it("is true in every installed display mode", () => {
    expect([...INSTALLED_DISPLAY_MODES]).toEqual(["standalone", "window-controls-overlay", "minimal-ui", "tabbed"]);
    for (const mode of INSTALLED_DISPLAY_MODES) expect(isInstalledApp(media(mode), {})).toBe(true);
  });

  it("is false in a browser tab, also in F11 full screen", () => {
    expect(isInstalledApp(media("browser"), {})).toBe(false);
    expect(isInstalledApp(media("fullscreen"), {})).toBe(false);
    expect(isInstalledApp(media("browser", "fullscreen"), {})).toBe(false);
    expect(isInstalledApp(media(), { standalone: false })).toBe(false);
  });

  it("is true for an iOS Home Screen app (navigator.standalone)", () => {
    expect(isInstalledApp(media("browser"), { standalone: true })).toBe(true);
  });

  it("is false when matchMedia throws", () => {
    const broken = () => {
      throw new Error("no matchMedia");
    };
    expect(isInstalledApp(broken, {})).toBe(false);
  });
});
